'use client';

import { useState, useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import { findLocalPrinters, printQzConnectionTest } from '@/lib/qzTrayClient';
import ThermalReceipt from '../../components/ThermalReceipt';
import RolesManagerModule from '../../components/RolesManagerModule';
import WebOrdersModule from '../../components/WebOrdersModule';
import { getRoles, getUsers } from '../../utils/rolesManager';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid
} from 'recharts';

type Product = {
  id: number;
  name: string;
  barcode?: string;
  costPrice: number;
  profitMargin?: number;
  price: number;
  category: string;
  description?: string;
  taxable: boolean;
  stock: number;
  unitType?: 'unit' | 'kg';
  image?: string;
  active?: boolean;
  hasSales?: boolean;
};

type CartItem = Product & {
  quantity: number;
};

type PaymentMethodType =
  | 'Efectivo USD'
  | 'Efectivo Bs'
  | 'Pago Móvil'
  | 'Zelle'
  | 'Binance Pay'
  | 'Tarjetas de débito'
  | 'Tarjetas de crédito'
  | 'Crédito / Fiado'
  | 'Pago mixto';

type SaleRecord = {
  id: number;
  date: string;
  items: CartItem[];
  subtotalUSD: number;
  ivaUSD: number;
  totalUSD: number;
  totalBs: number;
  exchangeRate: number;
  paymentMethod: PaymentMethodType;
  changeUSD: number;
  clientName?: string;
  clientDocument?: string;
  clientPhone?: string;
  created_at?: string;
  cashRegisterId?: number;
  payments?: Array<{ method?: string; amount?: number; currency?: string }>;
};

type CreditPayment = {
  id: number;
  method: string;
  currency: 'USD' | 'VES';
  amount: number;
  amountUSD: number;
  exchangeRate: number;
  createdAt: string;
  userName?: string;
};

type CreditAccount = {
  id: number;
  clientName: string;
  clientPhone: string;
  clientDocument: string;
  totalDebtUSD: number;
  totalDebtBs: number;
  paidUSD: number;
  paidBs: number;
  balanceUSD: number;
  balanceBs: number;
  date: string;
  status: 'Pendiente' | 'Pagado';
  saleId: number;
  exchangeRate: number;
  payments: CreditPayment[];
};

type PayableAccount = {
  id: number;
  providerName: string;
  providerDocument: string;
  description: string;
  totalDebtUSD: number;
  totalDebtBs: number;
  dueDate: string;
  date: string;
  status: 'Pendiente' | 'Pagado';
};

const IVA_RATE = 0.16;

async function readJson<T = any>(
  response: Response
): Promise<T> {
  const text = await response.text();

  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(
      `Respuesta inválida del servidor (${response.status}): ${text.slice(
        0,
        200
      )}`
    );
  }
}

/* ============================================================
   SELECTOR DE CLIENTES
============================================================ */

function POSCustomerSelector({
  onSelectCustomer
}: {
  onSelectCustomer: (client: {
    name: string;
    document: string;
    phone: string;
  }) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDoc, setNewDoc] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const searchCustomers = async () => {
      if (query.trim().length < 2) {
        setResults([]);
        setShowDropdown(false);
        return;
      }

      try {
        const res = await fetch(
          `/api/customers?q=${encodeURIComponent(query.trim())}`,
          { cache: 'no-store' }
        );

        const data = await readJson(res);

        if (!res.ok) {
          throw new Error(data.error || 'No se pudieron buscar los clientes.');
        }

        const customers = Array.isArray(data)
          ? data
          : Array.isArray(data.customers)
            ? data.customers
            : [];

        if (!cancelled) {
          setResults(customers);
          setShowDropdown(true);
        }
      } catch (error) {
        console.error('Error buscando clientes:', error);
        if (!cancelled) {
          setResults([]);
        }
      }
    };

    searchCustomers();

    return () => {
      cancelled = true;
    };
  }, [query]);

  const handleRegisterQuickCustomer = async () => {

    const customerName = newName.trim();

    if (!customerName || saving) return;

    setSaving(true);

    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: customerName,
          rif_ci: newDoc.trim(),
          phone: newPhone.trim()
        })
      });

      const data = await readJson(res);

      if (!res.ok || data.success === false) {
        throw new Error(
          data.error || 'No se pudo registrar el cliente.'
        );
      }

      const customer = data.customer || data.data || {};

      onSelectCustomer({
        name: customer.name || customerName,
        document:
          customer.rif_ci ||
          customer.document ||
          newDoc.trim() ||
          'N/A',
        phone: customer.phone || newPhone.trim() || 'N/A'
      });

      setQuery(customer.name || customerName);
      setIsAddingNew(false);
      setNewName('');
      setNewDoc('');
      setNewPhone('');
      setShowDropdown(false);

      alert('¡Cliente registrado y seleccionado!');
    } catch (error: any) {
      console.error('Error registrando cliente:', error);
      alert(error.message || 'Error al registrar el cliente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="relative space-y-2">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <input
            type="text"
            placeholder="🔍 Buscar cliente (Nombre / Cédula)..."
            value={query}
            onChange={e => {
              setQuery(e.target.value);
              setShowDropdown(true);
            }}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-blue-500 transition shadow-2xs"
          />

          {showDropdown && (
            <ul className="absolute z-20 w-full bg-white border border-slate-200 mt-1 shadow-xl max-h-40 overflow-y-auto rounded-xl text-xs">
              {results.length === 0 ? (
                <li className="p-3 text-slate-500 text-center">
                  No se encontraron clientes.
                </li>
              ) : (
                results.map((c: any) => (
                  <li
                    key={c.id}
                    className="p-2.5 hover:bg-blue-50 cursor-pointer border-b border-slate-100 flex justify-between items-center transition"
                    onClick={() => {
                      onSelectCustomer({
                        name: c.name || '',
                        document: c.rif_ci || c.document || 'N/A',
                        phone: c.phone || 'N/A'
                      });

                      setQuery(c.name || '');
                      setShowDropdown(false);
                    }}
                  >
                    <span className="font-bold text-slate-800">
                      {c.name}
                    </span>
                    <span className="text-slate-500">
                      {c.rif_ci || c.document || ''}
                    </span>
                  </li>
                ))
              )}
            </ul>
          )}
        </div>

        <button
          type="button"
          onClick={() => setIsAddingNew(!isAddingNew)}
          className="bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200 px-3 py-2.5 rounded-xl text-xs font-bold transition shadow-2xs"
        >
          {isAddingNew ? 'Cancelar' : '+ Nuevo'}
        </button>
      </div>

      {isAddingNew && (
        <div
          className="bg-blue-50/70 p-3.5 rounded-2xl border border-blue-200 space-y-2.5 animate-fadeIn"
        >
          <div className="text-[11px] font-extrabold text-blue-900">
            Registro Rápido de Cliente
          </div>

          <input
            type="text"
            placeholder="Nombre y Apellido *"
            required
            value={newName}
            onChange={e => setNewName(e.target.value)}
            className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs shadow-2xs"
          />

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Cédula / RIF"
              value={newDoc}
              onChange={e => setNewDoc(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs shadow-2xs"
            />

            <input
              type="text"
              placeholder="Teléfono"
              value={newPhone}
              onChange={e => setNewPhone(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs shadow-2xs"
            />
          </div>

          <button
            type="button"
            onClick={handleRegisterQuickCustomer}
            disabled={saving}
            className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-xl py-2 text-xs font-bold shadow-sm transition"
          >
            {saving ? 'Guardando...' : 'Guardar y Seleccionar ⚡'}
          </button>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   DIRECTORIO DE CLIENTES
============================================================ */

function CustomersDirectoryModule() {
  const [customers, setCustomers] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [rifCi, setRifCi] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadCustomers = async () => {
    try {
      setLoading(true);

      const res = await fetch('/api/customers', {
        cache: 'no-store'
      });

      const data = await readJson(res);

      if (!res.ok) {
        throw new Error(data.error || 'No se pudieron cargar los clientes.');
      }

      const list = Array.isArray(data)
        ? data
        : Array.isArray(data.customers)
          ? data.customers
          : [];

      setCustomers(list);
    } catch (error) {
      console.error('Error cargando clientes:', error);
      setCustomers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCustomers();
  }, []);

  const handleSaveCustomer = async (
    e: React.FormEvent
  ) => {
    e.preventDefault();

    if (!name.trim() || saving) return;

    setSaving(true);

    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: name.trim(),
          rif_ci: rifCi.trim(),
          phone: phone.trim(),
          address: address.trim()
        })
      });

      const data = await readJson(res);

      if (!res.ok || data.success === false) {
        throw new Error(
          data.error || 'No se pudo guardar el cliente.'
        );
      }

      setName('');
      setRifCi('');
      setPhone('');
      setAddress('');

      await loadCustomers();

      alert('¡Cliente guardado con éxito!');
    } catch (error: any) {
      console.error('Error guardando cliente:', error);
      alert(error.message || 'Error al guardar el cliente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200/80 rounded-3xl p-6 shadow-sm space-y-6">
      <div className="flex justify-between items-center border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-lg font-extrabold text-slate-800">
            👥 Directorio de Clientes Frecuentes
          </h3>

          <p className="text-xs text-slate-500">
            Base de datos de compradores para créditos y facturación rápida.
          </p>
        </div>

        <span className="text-xs font-bold bg-blue-50 text-blue-700 px-3 py-1.5 rounded-xl border border-blue-200">
          Total: {customers.length}
        </span>
      </div>

      <form
        onSubmit={handleSaveCustomer}
        className="grid grid-cols-1 sm:grid-cols-5 gap-3 bg-slate-50/70 p-4 rounded-2xl border border-slate-200"
      >
        <input
          type="text"
          placeholder="Nombre *"
          required
          value={name}
          onChange={e => setName(e.target.value)}
          className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs shadow-2xs"
        />

        <input
          type="text"
          placeholder="Cédula / RIF"
          value={rifCi}
          onChange={e => setRifCi(e.target.value)}
          className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs shadow-2xs"
        />

        <input
          type="text"
          placeholder="Teléfono"
          value={phone}
          onChange={e => setPhone(e.target.value)}
          className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs shadow-2xs"
        />

        <input
          type="text"
          placeholder="Dirección"
          value={address}
          onChange={e => setAddress(e.target.value)}
          className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs shadow-2xs"
        />

        <button
          type="submit"
          disabled={saving}
          className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold py-2 rounded-xl text-xs shadow-sm transition"
        >
          {saving ? 'Guardando...' : 'Registrar 💾'}
        </button>
      </form>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 uppercase font-bold text-[10px]">
              <th className="p-3">Cliente</th>
              <th className="p-3">Cédula / RIF</th>
              <th className="p-3">Teléfono</th>
              <th className="p-3">Dirección</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={4} className="text-center py-8 text-slate-400">
                  Cargando clientes...
                </td>
              </tr>
            ) : customers.length === 0 ? (
              <tr>
                <td colSpan={4} className="text-center py-8 text-slate-400">
                  No hay clientes registrados.
                </td>
              </tr>
            ) : (
              customers.map((c: any) => (
                <tr
                  key={c.id}
                  className="hover:bg-slate-50/60 transition"
                >
                  <td className="p-3 font-bold text-slate-800">
                    {c.name || 'Sin nombre'}
                  </td>

                  <td className="p-3 text-slate-600">
                    {c.rif_ci || c.document || 'N/A'}
                  </td>

                  <td className="p-3 text-slate-600">
                    {c.phone || 'N/A'}
                  </td>

                  <td className="p-3 text-slate-600">
                    {c.address || 'N/A'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ============================================================
   DASHBOARD POS
============================================================ */

export default function DashboardPOS() {
  const [isMounted, setIsMounted] =
    useState(false);

  const [activeTab, setActiveTab] =
    useState<
      | 'welcome'
      | 'pos'
      | 'inventory'
      | 'reports'
      | 'accounts'
      | 'customers'
      | 'roles'
    >('welcome');

  const [products, setProducts] =
    useState<Product[]>([]);

  const [categoriesList, setCategoriesList] =
    useState<string[]>([]);

  const [newCategoryInput, setNewCategoryInput] =
    useState('');

  const [isAddingCategory, setIsAddingCategory] =
    useState(false);

  const [salesHistory, setSalesHistory] =
    useState<SaleRecord[]>([]);

  const [credits, setCredits] =
    useState<CreditAccount[]>([]);

  const [selectedCredit, setSelectedCredit] =
    useState<CreditAccount | null>(null);

  const [showCreditPaymentModal, setShowCreditPaymentModal] =
    useState(false);

  const [creditPaymentMethod, setCreditPaymentMethod] =
    useState<'Efectivo USD' | 'Efectivo Bs' | 'Pago Móvil' | 'Zelle' | 'Binance Pay'>('Efectivo USD');

  const [creditPaymentAmount, setCreditPaymentAmount] =
    useState('');

  const [isSavingCreditPayment, setIsSavingCreditPayment] =
    useState(false);

  const [isLoadingCredits, setIsLoadingCredits] =
    useState(false);

  const [payables, setPayables] =
    useState<PayableAccount[]>([]);

  const [exchangeRate, setExchangeRate] =
    useState<number>(778.33);

  /* ============================================================
     RESUMEN FINANCIERO DEL INVENTARIO
     Incluye productos activos e inactivos con stock mayor que 0.
     Conserva las cantidades fraccionarias de productos por kg.
  ============================================================ */

  const inventorySummary = products.reduce(
    (totals, product) => {
      const stock = Number(product.stock) || 0;

      // Solo se excluyen productos sin existencias.
      if (stock <= 0) return totals;

      const costPrice = Number(product.costPrice) || 0;
      const salePrice = Number(product.price) || 0;

      totals.totalProducts += 1;
      totals.totalStock += stock;
      totals.totalCost += stock * costPrice;
      totals.totalSale += stock * salePrice;

      return totals;
    },
    {
      totalProducts: 0,
      totalStock: 0,
      totalCost: 0,
      totalSale: 0,
    }
  );

  const inventoryPotentialProfit =
    inventorySummary.totalSale - inventorySummary.totalCost;

  const inventoryRate =
    Number(exchangeRate) > 0 ? Number(exchangeRate) : 0;

  const formatInventoryUSD = (value: number) =>
    `$${value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const formatInventoryBs = (value: number) =>
    `Bs. ${value.toLocaleString('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const [
    isSavingExchangeRate,
    setIsSavingExchangeRate
  ] = useState(false);

  const [
    exchangeRateMessage,
    setExchangeRateMessage
  ] = useState('');

  const [
    exchangeRateSource,
    setExchangeRateSource
  ] = useState<string | null>(null);

  const [currentUsername, setCurrentUsername] =
    useState<string>('');

  const [
    authenticatedUser,
    setAuthenticatedUser
  ] = useState<any>(null);

  const authenticatedUserId: number =
    Number(authenticatedUser?.id) || 0;

  const [isLoggingOut, setIsLoggingOut] =
    useState(false);

  const handleLogout = async () => {
    if (isLoggingOut) return;

    const confirmed = window.confirm(
      '¿Estás seguro de que deseas cerrar tu sesión?'
    );

    if (!confirmed) return;

    setIsLoggingOut(true);

    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store'
      });

      const data = await readJson(response);

      if (!response.ok || !data?.success) {
        throw new Error(
          data?.message || 'No se pudo cerrar la sesión.'
        );
      }

      localStorage.removeItem('pos_user');
      setAuthenticatedUser(null);
      setCurrentUsername('');
      window.location.replace('/login');
    } catch (error: any) {
      console.error('Error cerrando sesión:', error);
      alert(
        error?.message ||
          'Ocurrió un error al cerrar la sesión. Inténtalo nuevamente.'
      );
      setIsLoggingOut(false);
    }
  };

  const [rolesList, setRolesList] =
    useState(getRoles());

  const [usersList, setUsersList] =
    useState(getUsers());

  /* ============================================================
     CAJA
  ============================================================ */

  const [isCashOpen, setIsCashOpen] =
    useState(false);

  const [activeRegisterId, setActiveRegisterId] =
    useState<number | null>(null);

  const [showOpenCashModal, setShowOpenCashModal] =
    useState(false);

  const [showCloseCashModal, setShowCloseCashModal] =
    useState(false);

  const [openingUSD, setOpeningUSD] =
    useState('');

  const [openingBs, setOpeningBs] =
    useState('');

  const [countedUSD, setCountedUSD] =
    useState('');

  const [countedBs, setCountedBs] =
    useState('');

  const [cashClosingReport, setCashClosingReport] =
    useState<any | null>(null);

  const [showCashClosingReport, setShowCashClosingReport] =
    useState(false);

  /* ============================================================
     INVENTARIO
  ============================================================ */

  const [
    isRestockModalOpen,
    setIsRestockModalOpen
  ] = useState(false);

  const [
    selectedProductForRestock,
    setSelectedProductForRestock
  ] = useState<Product | null>(null);

  const [restockAmount, setRestockAmount] =
    useState('');

  const [editUnitType, setEditUnitType] =
    useState<'unit' | 'kg'>('unit');

  const [isEditModalOpen, setIsEditModalOpen] =
    useState(false);

  const [editingProduct, setEditingProduct] =
    useState<Product | null>(null);

  const [editName, setEditName] =
    useState('');

  const [editPrice, setEditPrice] =
    useState('');

  const [editCostPrice, setEditCostPrice] =
    useState('');

  const [editProfitMargin, setEditProfitMargin] =
    useState('');

  const [editStock, setEditStock] =
    useState('');

  const [editCategory, setEditCategory] =
    useState('');

  const [editDescription, setEditDescription] =
    useState('');

  const [editImage, setEditImage] =
    useState('');

  const [editBarcode, setEditBarcode] = useState('');
  const [labelProduct, setLabelProduct] = useState<Product | null>(null);
  const [isBulkLabelModalOpen, setIsBulkLabelModalOpen] = useState(false);
  const [bulkLabelSelection, setBulkLabelSelection] = useState<Record<number, number>>({});
  const [bulkLabelCurrency, setBulkLabelCurrency] = useState<'USD' | 'VES' | 'BOTH'>('BOTH');
  const [bulkLabelSearch, setBulkLabelSearch] = useState('');
  const [qzPrinters, setQzPrinters] = useState<string[]>([]);
  const [qzSelectedPrinter, setQzSelectedPrinter] = useState('');
  const [qzStatus, setQzStatus] = useState('QZ Tray no conectado');
  const [qzBusy, setQzBusy] = useState(false);
  const bulkLabelPrintRef = useRef<HTMLDivElement | null>(null);
  const labelBarcodeRef = useRef<SVGSVGElement | null>(null);
  const labelPrintBarcodeRef = useRef<SVGSVGElement | null>(null);
  const [printerPaperWidth, setPrinterPaperWidth] = useState<'58mm' | '80mm'>('80mm');
  const [autoPrintTicket, setAutoPrintTicket] = useState(false);
  const [scannerCode, setScannerCode] = useState('');
  const [scannerFeedback, setScannerFeedback] = useState('Lector listo. Escanea un código y presiona ENTER.');
  const [scannerTestMode, setScannerTestMode] = useState(false);

  const [editTaxable, setEditTaxable] = useState(true);

  const [
    inventoryFilterMode,
    setInventoryFilterMode
  ] = useState<'all' | 'low'>(
    'all'
  );

  const [
    reportFilterPeriod,
    setReportFilterPeriod
  ] = useState<
    'all' | 'today' | 'week' | 'month' | 'currentMonth' | 'previousMonth' | 'custom'
  >('month');

  const [reportStartDate, setReportStartDate] = useState('');
  const [reportEndDate, setReportEndDate] = useState('');

  /* ============================================================
     CUENTAS
  ============================================================ */

  const [newProviderName, setNewProviderName] =
    useState('');

  const [newProviderDoc, setNewProviderDoc] =
    useState('');

  const [newPayableDesc, setNewPayableDesc] =
    useState('');

  const [
    newPayableAmountUSD,
    setNewPayableAmountUSD
  ] = useState('');

  const [newDueDate, setNewDueDate] =
    useState('');

  /* ============================================================
     CARRITO / CHECKOUT
  ============================================================ */

  const [cart, setCart] =
    useState<CartItem[]>([]);

  const [weighingProduct, setWeighingProduct] =
    useState<Product | null>(null);
  const [manualWeight, setManualWeight] = useState('');
  const [weighingMode, setWeighingMode] =
    useState<'add' | 'edit'>('add');

  const [
    isCheckoutModalOpen,
    setIsCheckoutModalOpen
  ] = useState(false);

  const [cashGivenUSD, setCashGivenUSD] =
    useState<string>('');

  const [isMixedPayment, setIsMixedPayment] =
    useState(false);

  const [mixedCashUSD, setMixedCashUSD] =
    useState('');

  const [mixedCashBs, setMixedCashBs] =
    useState('');

  const [mixedPagoMovilBs, setMixedPagoMovilBs] =
    useState('');

  const [mixedZelleUSD, setMixedZelleUSD] =
    useState('');

  const [mixedBinanceUSD, setMixedBinanceUSD] =
    useState('');

  const [mixedDebitCardBs, setMixedDebitCardBs] =
    useState('');

  const [mixedCreditCardBs, setMixedCreditCardBs] =
    useState('');

  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethodType>(
      'Efectivo USD'
    );

  const [clientName, setClientName] =
    useState('');

  const [clientPhone, setClientPhone] =
    useState('');

  const [clientDocument, setClientDocument] =
    useState('');

  const [searchTerm, setSearchTerm] =
    useState('');

  const [selectedCategory, setSelectedCategory] =
    useState('Todos');

  const [newBarcode, setNewBarcode] = useState('');

  /* ============================================================
     PEDIDO WEB CARGADO EN POS
  ============================================================ */

  const [loadedWebOrder, setLoadedWebOrder] =
    useState<any | null>(null);

  /* ============================================================
     NUEVO PRODUCTO
  ============================================================ */

  const [newName, setNewName] =
    useState('');

  const [newCostPrice, setNewCostPrice] =
    useState('');

  const [newPrice, setNewPrice] =
    useState('');

  const [newProfitMargin, setNewProfitMargin] =
    useState('');

  const [newCategory, setNewCategory] =
    useState('Comida');

  const [newDescription, setNewDescription] =
    useState('');

  const [newTaxable, setNewTaxable] =
    useState(true);

  const [newStock, setNewStock] =
    useState('');

  const [newUnitType, setNewUnitType] =
    useState<'unit' | 'kg'>('unit');

  const [newImage, setNewImage] =
    useState('');

  const [selectedFileName, setSelectedFileName] =
    useState('');

  const [
    isUploadingImage,
    setIsUploadingImage
  ] = useState(false);

  /* ============================================================
     TICKET / ÉXITO
  ============================================================ */

  const [lastPrintedSale, setLastPrintedSale] =
    useState<any>(null);

  const [
    successModalData,
    setSuccessModalData
  ] = useState<{
    isOpen: boolean;
    changeUSD: number;
    changeBs: number;
    isCredit: boolean;
    clientName?: string;
  } | null>(null);

  useEffect(() => {
    if (!successModalData?.isOpen || !autoPrintTicket || !lastPrintedSale) return;
    const timer = window.setTimeout(() => window.print(), 500);
    return () => window.clearTimeout(timer);
  }, [successModalData?.isOpen, autoPrintTicket, lastPrintedSale]);

  useEffect(() => {
    if (!labelProduct || !labelBarcodeRef.current) return;
    if (!labelProduct.barcode) {
      labelBarcodeRef.current.innerHTML = '';
      if (labelPrintBarcodeRef.current) labelPrintBarcodeRef.current.innerHTML = '';
      return;
    }
    try {
      const options = {
        format: 'CODE128',
        displayValue: true,
        font: 'Arial',
        fontSize: 12,
        height: 48,
        margin: 4,
        width: 1.6,
        lineColor: '#111827',
        background: '#ffffff'
      };
      JsBarcode(labelBarcodeRef.current, labelProduct.barcode, options);
      if (labelPrintBarcodeRef.current) JsBarcode(labelPrintBarcodeRef.current, labelProduct.barcode, options);
    } catch (error) {
      console.error('No se pudo generar la etiqueta:', error);
    }
  }, [labelProduct]);

  useEffect(() => {
    if (!isBulkLabelModalOpen) return;
    const root = bulkLabelPrintRef.current;
    if (!root) return;
    root.querySelectorAll<SVGSVGElement>('svg[data-label-barcode]').forEach(svg => {
      const code = svg.getAttribute('data-label-barcode') || '';
      if (!code) return;
      try {
        JsBarcode(svg, code, {
          format: 'CODE128', displayValue: true, font: 'Arial', fontSize: 10,
          height: 34, margin: 2, width: 1.35, lineColor: '#111827', background: '#ffffff'
        });
      } catch (error) {
        console.error('No se pudo generar el código de la etiqueta:', error);
      }
    });
  }, [isBulkLabelModalOpen, bulkLabelSelection, bulkLabelCurrency, exchangeRate]);

  const openBulkLabels = () => {
    setBulkLabelSelection({});
    setBulkLabelSearch('');
    setBulkLabelCurrency('BOTH');
    if (typeof window !== 'undefined') {
      setQzSelectedPrinter(window.localStorage.getItem('pos-enterprise-qz-printer') || '');
    }
    setIsBulkLabelModalOpen(true);
  };

  const handleFindQzPrinters = async () => {
    setQzBusy(true);
    setQzStatus('Conectando con QZ Tray y buscando impresoras...');
    try {
      const printers = await findLocalPrinters();
      setQzPrinters(printers);
      if (printers.length === 0) {
        setQzSelectedPrinter('');
        setQzStatus('QZ Tray conectado, pero Windows no informó impresoras instaladas.');
        return;
      }

      const saved = typeof window !== 'undefined'
        ? window.localStorage.getItem('pos-enterprise-qz-printer') || ''
        : '';
      const preferred = printers.find(name => name === saved)
        || printers.find(name => /roccia|rc[- ]?5801|pos[- ]?58/i.test(name))
        || printers[0];

      setQzSelectedPrinter(preferred);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('pos-enterprise-qz-printer', preferred);
      }
      setQzStatus(`Conectado. ${printers.length} impresora(s) detectada(s).`);
    } catch (error: any) {
      console.error('Error conectando con QZ Tray:', error);
      setQzStatus(error?.message || 'No se pudo conectar con QZ Tray. Verifica que esté instalado y abierto.');
    } finally {
      setQzBusy(false);
    }
  };

  const handleQzPrinterChange = (printerName: string) => {
    setQzSelectedPrinter(printerName);
    if (typeof window !== 'undefined') {
      if (printerName) window.localStorage.setItem('pos-enterprise-qz-printer', printerName);
      else window.localStorage.removeItem('pos-enterprise-qz-printer');
    }
  };

  const handleQzTestPrint = async () => {
    if (!qzSelectedPrinter || qzBusy) return;
    setQzBusy(true);
    setQzStatus('Enviando prueba directa a la impresora...');
    try {
      await printQzConnectionTest(qzSelectedPrinter);
      setQzStatus('Prueba enviada correctamente a la impresora.');
      alert('QZ Tray envió la prueba de impresión. Verifica el papel de la Roccia RC-5801.');
    } catch (error: any) {
      console.error('Error en prueba QZ Tray:', error);
      setQzStatus(error?.message || 'No se pudo enviar la prueba de impresión.');
      alert(error?.message || 'No se pudo imprimir la prueba.');
    } finally {
      setQzBusy(false);
    }
  };

  const selectedBulkLabelProducts = products.filter(product =>
    Number(bulkLabelSelection[product.id] || 0) > 0
  );

  const bulkLabelCopies = selectedBulkLabelProducts.reduce(
    (total, product) => total + Number(bulkLabelSelection[product.id] || 0), 0
  );

  const printBulkLabels = () => {
    const printRoot = bulkLabelPrintRef.current;
    if (!printRoot || bulkLabelCopies <= 0) return;

    // Validar que React haya renderizado exactamente las copias solicitadas.
    const sourceLabels = Array.from(
      printRoot.querySelectorAll<HTMLElement>('.price-label-print')
    );

    if (sourceLabels.length !== bulkLabelCopies) {
      console.error('La cantidad de etiquetas preparadas no coincide con la seleccionada.', {
        expected: bulkLabelCopies,
        actual: sourceLabels.length
      });
      alert(`No se puede imprimir: se esperaban ${bulkLabelCopies} etiquetas y se prepararon ${sourceLabels.length}.`);
      return;
    }

    // Abrir la ventana directamente desde el clic para evitar el bloqueo
    // de ventanas emergentes del navegador.
    const printWindow = window.open('', '_blank', 'width=600,height=800');

    if (!printWindow) {
      alert('Chrome bloqueó la ventana de impresión. Permite las ventanas emergentes para este sitio e inténtalo nuevamente.');
      return;
    }

    const labelsHtml = sourceLabels.map(label => label.outerHTML).join('');

    try {
      printWindow.document.open();
      printWindow.document.write(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Etiquetas de precios - POS Enterprise</title>
  <style>
    @page { size: 58mm 32mm; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body { width: 58mm !important; min-width: 58mm !important; margin: 0 !important; padding: 0 !important; background: #fff !important; color: #000 !important; font-family: Arial, sans-serif !important; }
    #bulk-price-label-print { display: block !important; width: 58mm !important; min-width: 58mm !important; margin: 0 !important; padding: 0 !important; }
    .price-label-print {
      display: flex !important; flex: none !important; flex-direction: column !important;
      align-items: center !important; justify-content: center !important; position: relative !important;
      width: 58mm !important; min-width: 58mm !important; max-width: 58mm !important;
      height: 32mm !important; min-height: 32mm !important; max-height: 32mm !important;
      margin: 0 !important; padding: 2mm 3mm !important; overflow: hidden !important;
      background: #fff !important; color: #000 !important; font-family: Arial, sans-serif !important;
      text-align: center !important; break-inside: avoid !important; page-break-inside: avoid !important;
      break-after: auto !important; page-break-after: auto !important;
    }
    .price-label-print:not(:last-child) { break-after: page !important; page-break-after: always !important; }
    .price-label-name { display: block !important; width: 100% !important; font-size: 11pt !important; line-height: 1.05 !important; font-weight: 900 !important; max-height: 6mm !important; overflow: hidden !important; overflow-wrap: anywhere !important; text-transform: uppercase !important; }
    .price-label-usd { font-size: 21pt !important; line-height: 1 !important; font-weight: 900 !important; white-space: nowrap !important; }
    .price-label-ves { font-size: 16pt !important; line-height: 1 !important; font-weight: 900 !important; white-space: nowrap !important; }
    .price-label-barcode { display: block !important; width: 44mm !important; max-width: 44mm !important; height: 7mm !important; max-height: 7mm !important; }
    .price-label-code { font-size: 6pt !important; line-height: 1 !important; letter-spacing: 0.5px !important; }
    .price-label-brand { font-size: 5pt !important; line-height: 1 !important; font-weight: 700 !important; margin-top: 0.5mm !important; }
    @media screen { body { margin: 0 auto !important; } }
  </style>
</head>
<body>
  <main id="bulk-price-label-print">${labelsHtml}</main>
  <script>
    window.addEventListener('load', function () {
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          window.focus();
          window.print();
        });
      });
    });
    window.addEventListener('afterprint', function () { window.close(); });
  <\/script>
</body>
</html>`);
      printWindow.document.close();
    } catch (error) {
      console.error('Error preparando la impresión de etiquetas:', error);
      printWindow.close();
      alert('No se pudo preparar la vista previa de las etiquetas. Inténtalo nuevamente.');
    }
  };

  /* ============================================================
     SUBIR IMAGEN
  ============================================================ */

  const handleImageUploadToImgBB = async (
    e: React.ChangeEvent<HTMLInputElement>,
    isEditMode = false
  ) => {
    const files = e.target.files;

    if (!files || files.length === 0) {
      return;
    }

    const file = files[0];

    if (!isEditMode) {
      setSelectedFileName(
        file.name
      );
    }

    setIsUploadingImage(true);

    const formData = new FormData();
    formData.append('image', file);

    try {
      const response = await fetch(
        '/api/upload',
        {
          method: 'POST',
          body: formData
        }
      );

      const data = await response.json();

      if (data.success) {
        if (isEditMode) {
          setEditImage(data.url);
        } else {
          setNewImage(data.url);
        }
      } else {
        alert(
          'Error al subir la imagen: ' +
            (data.error ||
              'Desconocido')
        );
      }
    } catch (error) {
      console.error('Error:', error);

      alert(
        'Error de red al conectar con el servidor.'
      );
    } finally {
      setIsUploadingImage(false);
    }
  };

  /* ============================================================
     CATEGORÍAS
  ============================================================ */

  const handleCreateCategory = (
    e: React.FormEvent
  ) => {
    e.preventDefault();

    if (!newCategoryInput.trim()) {
      return;
    }

    const formattedCat =
      newCategoryInput
        .trim()
        .toUpperCase();

    if (
      !categoriesList.includes(
        formattedCat
      )
    ) {
      setCategoriesList(prev => [
        ...prev,
        formattedCat
      ]);
    }

    setNewCategory(formattedCat);
    setNewCategoryInput('');
    setIsAddingCategory(false);

    alert(
      `¡Categoría "${formattedCat}" creada y seleccionada!`
    );
  };

  /* ============================================================
     USUARIO ACTUAL
  ============================================================ */

  const currentUserObj =
    (authenticatedUserId
      ? usersList.find(
          (u: any) =>
            Number(u?.id) ===
            authenticatedUserId
        )
      : undefined) ||
    authenticatedUser ||
    usersList[0];

  const currentRoleObj =
    rolesList.find((r: any) => {
      const roleId = String(
        r.id ?? ''
      ).toLowerCase();

      const roleName = String(
        r.name ?? ''
      ).toLowerCase();

      const userRole = String(
        currentUserObj?.role ?? ''
      ).toLowerCase();

      return (
        roleId === userRole ||
        roleName === userRole
      );
    }) || rolesList[0];

  const userPermissions =
    currentRoleObj
      ? currentRoleObj.permissions
      : [];

  /* ============================================================
     VERIFICAR CAJA
  ============================================================ */

  const checkCashRegisterStatus =
    async (
      onOpenPOS = false
    ) => {
      try {
        const userId =
          authenticatedUserId;

        if (
          !Number.isInteger(
            userId
          ) ||
          userId <= 0
        ) {
          console.error(
            'Usuario actual inválido:',
            currentUserObj
          );
          return;
        }

        const res = await fetch(
          `/api/cash?userId=${userId}`,
          {
            method: 'GET',
            cache: 'no-store'
          }
        );

        const data =
          await readJson(res);

        if (
          data.success &&
          data.isOpen &&
          data.register
        ) {
          const registerId =
            Number(
              data.register.id
            );

          setIsCashOpen(true);
          setActiveRegisterId(
            registerId
          );

          if (onOpenPOS) {
            setActiveTab('pos');
          }
        } else {
          setIsCashOpen(false);
          setActiveRegisterId(
            null
          );

          if (onOpenPOS) {
            setShowOpenCashModal(
              true
            );
          }
        }
      } catch (error) {
        console.error(
          'Error verificando estatus de caja:',
          error
        );

        if (onOpenPOS) {
          setShowOpenCashModal(
            true
          );
        }
      }
    };

  /* ============================================================
     CUENTAS POR COBRAR / ABONOS
  ============================================================ */

  const loadCredits = async () => {
    setIsLoadingCredits(true);
    try {
      const response = await fetch('/api/credits', {
        method: 'GET',
        cache: 'no-store'
      });
      const data = await readJson(response);

      if (!response.ok || data?.success === false) {
        throw new Error(data?.error || 'No se pudieron cargar las cuentas por cobrar.');
      }

      const rows = Array.isArray(data)
        ? data
        : Array.isArray(data?.credits)
          ? data.credits
          : Array.isArray(data?.data)
            ? data.data
            : [];

      const normalized: CreditAccount[] = rows.map((credit: any) => {
        const totalDebtUSD = Number(credit.totalDebtUSD ?? credit.total_debt_usd ?? 0);
        const totalDebtBs = Number(credit.totalDebtBs ?? credit.total_debt_bs ?? 0);
        const paidUSD = Number(credit.paidUSD ?? credit.paid_usd ?? 0);
        const paidBs = Number(credit.paidBs ?? credit.paid_bs ?? 0);
        const balanceUSD = Number(credit.balanceUSD ?? credit.balance_usd ?? Math.max(0, totalDebtUSD - paidUSD));
        const balanceBs = Number(credit.balanceBs ?? credit.balance_bs ?? Math.max(0, totalDebtBs - paidBs));
        const payments = Array.isArray(credit.payments) ? credit.payments : [];

        return {
          id: Number(credit.id ?? credit.saleId ?? credit.sale_id),
          saleId: Number(credit.saleId ?? credit.sale_id ?? credit.id),
          clientName: String(credit.clientName ?? credit.client_name ?? 'Cliente Genérico'),
          clientPhone: String(credit.clientPhone ?? credit.client_phone ?? 'N/A'),
          clientDocument: String(credit.clientDocument ?? credit.client_document ?? 'N/A'),
          date: String(credit.date ?? credit.created_at ?? ''),
          exchangeRate: Number(credit.exchangeRate ?? credit.exchange_rate ?? exchangeRate),
          totalDebtUSD,
          totalDebtBs,
          paidUSD,
          paidBs,
          balanceUSD,
          balanceBs,
          status: String(credit.status || (balanceUSD <= 0.009 ? 'Pagado' : 'Pendiente')) === 'Pagado' || balanceUSD <= 0.009 ? 'Pagado' : 'Pendiente',
          payments: payments.map((payment: any) => ({
            id: Number(payment.id || 0),
            method: String(payment.method || payment.payment_method || ''),
            currency: String(payment.currency || 'USD').toUpperCase() === 'VES' ? 'VES' : 'USD',
            amount: Number(payment.amount || 0),
            amountUSD: Number(payment.amountUSD ?? payment.amount_usd ?? 0),
            exchangeRate: Number(payment.exchangeRate ?? payment.exchange_rate ?? credit.exchangeRate ?? exchangeRate),
            createdAt: String(payment.createdAt ?? payment.created_at ?? ''),
            userName: payment.userName ?? payment.user_name ?? undefined
          }))
        };
      }).filter((credit: CreditAccount) => Number.isInteger(credit.saleId) && credit.saleId > 0);

      setCredits(normalized);
    } catch (error) {
      console.error('Error cargando cuentas por cobrar:', error);
    } finally {
      setIsLoadingCredits(false);
    }
  };

  const openCreditPayment = async (credit: CreditAccount) => {
    if (credit.balanceUSD <= 0.009) return;

    const userId = authenticatedUserId;
    if (!Number.isInteger(userId) || userId <= 0) {
      alert('No se pudo identificar al usuario actual.');
      return;
    }

    try {
      const cashResponse = await fetch(`/api/cash?userId=${userId}`, { cache: 'no-store' });
      const cashData = await readJson(cashResponse);
      if (!cashResponse.ok || !cashData?.success || !cashData?.isOpen || !cashData?.register) {
        setIsCashOpen(false);
        setActiveRegisterId(null);
        setShowCreditPaymentModal(false);
        setShowOpenCashModal(true);
        alert('Debe abrir una caja para registrar un abono.');
        return;
      }

      const registerId = Number(cashData.register.id);
      if (!Number.isInteger(registerId) || registerId <= 0) {
        alert('La caja abierta no tiene un ID válido.');
        return;
      }

      setIsCashOpen(true);
      setActiveRegisterId(registerId);
      setSelectedCredit(credit);
      setCreditPaymentMethod('Efectivo USD');
      setCreditPaymentAmount('');
      setShowCreditPaymentModal(true);
    } catch (error) {
      console.error('Error verificando caja para abono:', error);
      alert('No se pudo verificar la caja. Intente nuevamente.');
    }
  };

  const handleCreditPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCredit || isSavingCreditPayment) return;

    const amount = Number(creditPaymentAmount);
    const isVES = creditPaymentMethod === 'Efectivo Bs' || creditPaymentMethod === 'Pago Móvil';
    const rate = Number(exchangeRate);

    if (!Number.isFinite(amount) || amount <= 0) {
      alert('Ingrese un monto de abono válido.');
      return;
    }
    if (!Number.isFinite(rate) || rate <= 0) {
      alert('La tasa de cambio no es válida.');
      return;
    }

    const amountUSD = isVES ? amount / rate : amount;
    if (amountUSD - selectedCredit.balanceUSD > 0.009) {
      alert(`El abono supera el saldo pendiente de $${selectedCredit.balanceUSD.toFixed(2)}.`);
      return;
    }

    const userId = authenticatedUserId;
    if (!Number.isInteger(userId) || userId <= 0) {
      alert('No se pudo identificar al usuario actual.');
      return;
    }

    setIsSavingCreditPayment(true);
    try {
      const cashResponse = await fetch(`/api/cash?userId=${userId}`, { cache: 'no-store' });
      const cashData = await readJson(cashResponse);
      if (!cashResponse.ok || !cashData?.success || !cashData?.isOpen || !cashData?.register) {
        setIsCashOpen(false);
        setActiveRegisterId(null);
        setShowCreditPaymentModal(false);
        setShowOpenCashModal(true);
        alert('La caja ya no está abierta. Abra una caja antes de registrar el abono.');
        return;
      }

      const cashRegisterId = Number(cashData.register.id);
      const response = await fetch('/api/credits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          saleId: selectedCredit.saleId,
          amount,
          method: creditPaymentMethod,
          exchangeRate: rate,
          userId,
          cashRegisterId
        })
      });
      const data = await readJson(response);
      if (!response.ok || !data?.success) {
        throw new Error(data?.error || 'No se pudo registrar el abono.');
      }

      setIsCashOpen(true);
      setActiveRegisterId(cashRegisterId);
      setShowCreditPaymentModal(false);
      setSelectedCredit(null);
      setCreditPaymentAmount('');
      await loadCredits();
      alert('Abono registrado correctamente.');
    } catch (error: any) {
      console.error('Error registrando abono:', error);
      alert(error?.message || 'Ocurrió un error al registrar el abono.');
    } finally {
      setIsSavingCreditPayment(false);
    }
  };

  /* ============================================================
     TASA DE CAMBIO
  ============================================================ */

  const loadExchangeRate = async () => {
    try {
      const res = await fetch(
        '/api/exchange-rate',
        {
          method: 'GET',
          cache: 'no-store'
        }
      );

      const data =
        await readJson(res);

      const parsedRate = Number(
        data.rate
      );

      if (
        data.success &&
        Number.isFinite(
          parsedRate
        ) &&
        parsedRate > 0
      ) {
        setExchangeRate(
          parsedRate
        );

        setExchangeRateSource(
          data.source || null
        );

        return;
      }

      setExchangeRateSource(
        data.source || null
      );
    } catch (error) {
      console.error(
        'Error cargando la tasa de cambio:',
        error
      );
    }
  };

  const handleSaveExchangeRate =
    async () => {
      const rate = Number(
        exchangeRate
      );

      if (
        !Number.isFinite(rate) ||
        rate <= 0
      ) {
        alert(
          'Ingresa una tasa de cambio válida.'
        );
        return;
      }

      if (!authenticatedUserId) {
        alert(
          'No se pudo identificar al usuario autenticado.'
        );
        return;
      }

      setIsSavingExchangeRate(
        true
      );

      setExchangeRateMessage('');

      try {
        const res = await fetch(
          '/api/exchange-rate',
          {
            method: 'POST',
            headers: {
              'Content-Type':
                'application/json'
            },
            body: JSON.stringify({
              rate,
              userId:
                authenticatedUserId
            })
          }
        );

        const data =
          await readJson(res);

        if (
          !res.ok ||
          !data.success
        ) {
          throw new Error(
            data.error ||
              data.message ||
              'No se pudo guardar la tasa.'
          );
        }

        const savedRate = Number(
          data.rate
        );

        if (
          Number.isFinite(
            savedRate
          ) &&
          savedRate > 0
        ) {
          setExchangeRate(
            savedRate
          );
        }

        setExchangeRateSource(
          data.source || 'manual'
        );

        setExchangeRateMessage(
          'Tasa guardada correctamente en SQLite Cloud.'
        );

        await loadExchangeRate();
      } catch (error: any) {
        console.error(
          'Error guardando tasa de cambio:',
          error
        );

        setExchangeRateMessage(
          error?.message ||
            'No se pudo guardar la tasa.'
        );
      } finally {
        setIsSavingExchangeRate(
          false
        );
      }
    };

  /* ============================================================
     CARGA INICIAL
  ============================================================ */

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (
      !isMounted ||
      typeof window === 'undefined'
    )
      return;

    try {
      const savedUser =
        localStorage.getItem(
          'pos_user'
        );

      if (!savedUser) return;

      const parsedUser =
        JSON.parse(savedUser);

      const userId = Number(
        parsedUser?.id
      );

      if (
        !Number.isInteger(
          userId
        ) ||
        userId <= 0
      ) {
        console.error(
          'pos_user no contiene un ID válido:',
          parsedUser
        );
        return;
      }

      setAuthenticatedUser({
        ...parsedUser,
        id: userId
      });

      setCurrentUsername(
        parsedUser?.name ||
          parsedUser?.email ||
          ''
      );
    } catch (error) {
      console.error(
        'Error leyendo pos_user:',
        error
      );
    }
  }, [isMounted]);

  useEffect(() => {
    if (
      !isMounted ||
      !authenticatedUserId
    )
      return;

    checkCashRegisterStatus(
      false
    );
    loadCredits();

    if (
      typeof window !==
      'undefined'
    ) {
      const savedCredits =
        localStorage.getItem(
          'pos_credits'
        );

      if (savedCredits) {
        try {
          setCredits(
            JSON.parse(
              savedCredits
            )
          );
        } catch (e) {
          console.error(e);
        }
      }

      const savedPayables =
        localStorage.getItem(
          'pos_payables'
        );

      if (savedPayables) {
        try {
          setPayables(
            JSON.parse(
              savedPayables
            )
          );
        } catch (e) {
          console.error(e);
        }
      }

      loadExchangeRate();
    }
  }, [
    isMounted,
    authenticatedUserId
  ]);

  /* ============================================================
     SINCRONIZAR DATOS CLOUD
  ============================================================ */

  useEffect(() => {
    if (!isMounted) return;

    async function loadCloudData() {
      try {
        const prodRes =
          await fetch(
            '/api/products',
            {
              cache: 'no-store'
            }
          );

        const prodData =
          await prodRes.json();

        if (
          Array.isArray(
            prodData
          )
        ) {
          setProducts(
            prodData
          );

          const extractedCats =
            Array.from(
              new Set(
                prodData
                  .map(
                    (p: any) =>
                      p.category
                  )
                  .filter(Boolean)
              )
            );

          if (
            extractedCats.length >
            0
          ) {
            setCategoriesList(
              prev =>
                Array.from(
                  new Set([
                    ...prev,
                    ...extractedCats
                  ])
                ) as string[]
            );
          }
        }

        const salesRes =
          await fetch(
            '/api/sales',
            {
              cache: 'no-store'
            }
          );

        const salesData =
          await salesRes.json();

        if (
          salesData?.success &&
          Array.isArray(salesData.sales)
        ) {
          const formattedSales =
            salesData.sales.map(
              (sale: any) => ({
                id: Number(
                  sale.id
                ),

                items:
                  sale.items ||
                  [],

                subtotalUSD:
                  Number(
                    sale.subtotal_usd ||
                      sale.subtotalUSD ||
                      0
                  ),

                ivaUSD:
                  Number(
                    sale.iva_usd ||
                      sale.ivaUSD ||
                      0
                  ),

                totalUSD: Number(
                  sale.total_usd ?? sale.totalUSD ?? 0
                ),

                exchangeRate: Number(
                  sale.exchange_rate ?? sale.exchangeRate ?? exchangeRate
                ),

                totalBs: Number(
                  sale.total_ves ??
                  sale.total_bs ??
                  sale.totalBs ??
                  (
                    Number(sale.total_usd ?? sale.totalUSD ?? 0) *
                    Number(sale.exchange_rate ?? sale.exchangeRate ?? exchangeRate)
                  )
                ),

                paymentMethod:
                  sale.payment_method ||
                    sale.paymentMethod ||
                    'Efectivo USD',

                changeUSD:
                  Number(
                    sale.change_usd ||
                      sale.changeUSD ||
                      0
                  ),

                clientName:
                  sale.client_name ||
                    sale.clientName ||
                    'Cliente Genérico',

                cashRegisterId:
                  Number(
                    sale.cash_register_id ||
                      sale.cashRegisterId ||
                      0
                  ),

                date:
                  sale.created_at ||
                    sale.date ||
                    new Date().toLocaleString()
              })
            );

          setSalesHistory(
            formattedSales as SaleRecord[]
          );
        }
      } catch (error) {
        console.error(
          'Error sincronizando datos:',
          error
        );
      }
    }

    loadCloudData();
  }, [
    exchangeRate,
    isMounted
  ]);

  /* ============================================================
     ACTUALIZAR ROLES
  ============================================================ */

  useEffect(() => {
    const interval =
      setInterval(() => {
        setRolesList(
          getRoles()
        );

        setUsersList(
          getUsers()
        );
      }, 1000);

    return () =>
      clearInterval(interval);
  }, []);

  /* ============================================================
     CAMBIO DE MÓDULO
  ============================================================ */

  const handleTabChange = async (
    tab:
      | 'welcome'
      | 'pos'
      | 'inventory'
      | 'reports'
      | 'accounts'
      | 'customers'
      | 'roles'
  ) => {
    if (tab === 'pos') {
      try {
        const userId =
          authenticatedUserId;

        if (
          !Number.isInteger(
            userId
          ) ||
          userId <= 0
        ) {
          alert(
            'No se pudo identificar al usuario actual.'
          );
          return;
        }

        const res = await fetch(
          `/api/cash?userId=${userId}`,
          {
            method: 'GET',
            cache: 'no-store'
          }
        );

        const data =
          await res.json();

        if (
          data.success &&
          data.isOpen &&
          data.register
        ) {
          setIsCashOpen(true);

          setActiveRegisterId(
            Number(
              data.register.id
            )
          );

          setActiveTab('pos');
        } else {
          setIsCashOpen(false);
          setActiveRegisterId(
            null
          );
          setShowOpenCashModal(
            true
          );
        }
      } catch (err) {
        console.error(
          'Error verificando caja:',
          err
        );

        setShowOpenCashModal(
          true
        );
      }
    } else {
      setActiveTab(tab);
      if (tab === 'accounts' && userPermissions.includes('view_credits')) {
        loadCredits();
      }
    }
  };

  /* ============================================================
     ABRIR CAJA
  ============================================================ */

  const handleOpenCashSubmit =
    async (
      e: React.FormEvent
    ) => {
      e.preventDefault();

      const usd = Number(
        openingUSD || 0
      );

      const bs = Number(
        openingBs || 0
      );

      const userId =
        authenticatedUserId;

      if (
        !Number.isInteger(
          userId
        ) ||
        userId <= 0
      ) {
        alert(
          'No se pudo identificar correctamente al usuario.'
        );
        return;
      }

      try {
        const res =
          await fetch(
            '/api/cash',
            {
              method: 'POST',
              headers: {
                'Content-Type':
                  'application/json'
              },
              body: JSON.stringify({
                action: 'open',
                openingUSD: usd,
                openingBs: bs,
                userId
              })
            }
          );

        const data =
          await res.json();

        if (data.success) {
          alert(
            '¡Caja abierta exitosamente!'
          );

          setShowOpenCashModal(
            false
          );

          setOpeningUSD('');
          setOpeningBs('');

          setIsCashOpen(true);

          if (data.register) {
            setActiveRegisterId(
              Number(
                data.register.id
              )
            );
          }

          setActiveTab('pos');
        } else {
          alert(
            'Error: ' +
              (data.error ||
                'No se pudo abrir la caja.')
          );
        }
      } catch (err) {
        console.error(err);

        alert(
          'Error abriendo la caja.'
        );
      }
    };

  /* ============================================================
     CERRAR CAJA
  ============================================================ */

  const handleCloseCashSubmit =
    async () => {
      if (!activeRegisterId) {
        alert(
          'No se encontró el ID de la caja abierta actual.'
        );
        return;
      }

      const userId =
        authenticatedUserId;

      if (
        !Number.isInteger(
          userId
        ) ||
        userId <= 0
      ) {
        alert(
          'No se pudo identificar correctamente al usuario.'
        );
        return;
      }

      try {
        const res =
          await fetch(
            '/api/cash',
            {
              method: 'POST',
              headers: {
                'Content-Type':
                  'application/json'
              },
              body: JSON.stringify({
                action: 'close',
                registerId:
                  activeRegisterId,
                countedUSD: Number(
                  countedUSD || 0
                ),
                countedBs: Number(
                  countedBs || 0
                ),
                userId
              })
            }
          );

        const data =
          await res.json();

        if (data.success) {
          setCashClosingReport(data.report || null);
          setShowCashClosingReport(Boolean(data.report));

          setShowCloseCashModal(false);
          setCountedUSD('');
          setCountedBs('');
          setIsCashOpen(false);
          setActiveRegisterId(null);
          setActiveTab('welcome');
        } else {
          alert(
            'Error: ' +
              (data.error ||
                'No se pudo cerrar la caja.')
          );
        }
      } catch (err) {
        console.error(err);

        alert(
          'Error cerrando la caja.'
        );
      }
    };

  /* ============================================================
     CARGAR PEDIDO WEB EN POS
  ============================================================ */

  const handleLoadWebOrder = (
    order: any
  ) => {
    if (
      !isCashOpen ||
      !activeRegisterId
    ) {
      alert(
        'Abra una caja antes de cargar y facturar un pedido web.'
      );
      return;
    }

    const mappedItems: CartItem[] = (
      order.items || []
    )
      .map((item: any) => {
        const product =
          products.find(
            p =>
              p.id ===
              Number(
                item.product_id
              )
          );
        if (product) {
          return {
            ...product,
            id: Number(
              item.product_id
            ),
            name:
              item.name ||
              product.name,
            price: Number(
              item.price_at_sale
            ),
            taxable: Boolean(
              item.taxable
            ),
            quantity: Number(
              item.quantity
            )
          };
        }

        return {
          id: Number(
            item.product_id
          ),
          name:
            item.name ||
            'Producto',
          costPrice: 0,
          price: Number(
            item.price_at_sale
          ),
          category: 'Pedido Web',
          description:
            'Producto cargado desde pedido web.',
          taxable: Boolean(
            item.taxable
          ),
          stock:
            Number(
              item.current_stock
            ) || 0,
          quantity: Number(
            item.quantity
          )
        };
      })
      .filter(
        (
          item: CartItem
        ) =>
          Number.isInteger(
            item.id
          ) &&
          item.id > 0 &&
          item.quantity > 0
      );

    if (
      mappedItems.length === 0
    ) {
      alert(
        'No se pudieron cargar los productos de este pedido web.'
      );
      return;
    }

    const totalOrderUSD =
      Number(
        order.total_usd
      ) || 0;

    const webDeliveryCost =
      order.order_type ===
      'Delivery'
        ? order.delivery_zone ===
          'Guarenas'
          ? 2
          : 3
        : 0;

    const webSubtotal =
      Math.max(
        0,
        totalOrderUSD -
          webDeliveryCost
      );

    const webExchangeRate =
      Number(
        order.exchange_rate
      ) ||
      exchangeRate;

    const webTotalBs =
      Number(order.total_ves) ||
      totalOrderUSD *
        webExchangeRate;

    let preferredPayment:
      PaymentMethodType =
      'Efectivo USD';

    const webPayment =
      String(
        order.payment_method ||
          ''
      );

    if (
      webPayment ===
      'Pago Móvil (Bs)'
    ) {
      preferredPayment =
        'Pago Móvil';
    } else if (
      webPayment ===
      'Zelle / Binance'
    ) {
      preferredPayment =
        'Zelle';
    } else if (
      webPayment ===
      'Efectivo / Divisas'
    ) {
      preferredPayment =
        'Efectivo USD';
    } else if (
      [
        'Efectivo USD',
        'Efectivo Bs',
        'Pago Móvil',
        'Zelle',
        'Binance Pay',
        'Tarjetas de débito',
        'Tarjetas de crédito',
        'Crédito / Fiado'
      ].includes(
        webPayment
      )
    ) {
      preferredPayment =
        webPayment as PaymentMethodType;
    }

    setCart(
      mappedItems
    );

    setLoadedWebOrder({
      id: Number(order.id),

      customer_name:
        order.customer_name ||
        '',

      customer_phone:
        order.customer_phone ||
        '',

      customer_document:
        order.customer_document ||
        '',

      subtotalUSD:
        webSubtotal,

      totalUSD:
        totalOrderUSD,

      totalBs:
        webTotalBs,

      exchangeRate:
        webExchangeRate,

      order_type:
        order.order_type ||
        '',

      delivery_zone:
        order.delivery_zone ||
        '',

      delivery_address:
        order.delivery_address ||
        ''
    });

    setClientName(
      order.customer_name ||
        ''
    );

    setClientPhone(
      order.customer_phone ||
        ''
    );

    setClientDocument(
      order.customer_document ||
        ''
    );

    setPaymentMethod(
      preferredPayment
    );

    setCashGivenUSD('');
    setIsMixedPayment(false);
    setMixedCashUSD('');
    setMixedCashBs('');
    setMixedPagoMovilBs('');
    setMixedZelleUSD('');
    setMixedBinanceUSD('');
    setMixedDebitCardBs('');
    setMixedCreditCardBs('');

    setIsCheckoutModalOpen(
      false
    );

    alert(
      `Pedido web #${order.id} cargado al POS. Ahora puede procesar el pago.`
    );
  };

  /* ============================================================
     CARRITO
  ============================================================ */

  const openManualWeighing = (product: Product, mode: 'add' | 'edit' = 'add', initialWeight = '') => {
    setWeighingProduct(product);
    setWeighingMode(mode);
    setManualWeight(initialWeight);
  };

  const confirmManualWeighing = () => {
    if (!weighingProduct) return;
    const weight = Number(manualWeight.replace(',', '.'));
    if (!Number.isFinite(weight) || weight <= 0) {
      alert('Introduce un peso válido mayor que cero.');
      return;
    }
    const currentQty = cart.find(item => item.id === weighingProduct.id)?.quantity || 0;
    const requestedTotal = weighingMode === 'edit' ? weight : currentQty + weight;
    if (requestedTotal > weighingProduct.stock + 0.0000001) {
      alert(`Peso superior al inventario disponible (${weighingProduct.stock.toFixed(3)} kg).`);
      return;
    }
    setCart(prev => {
      const exists = prev.some(item => item.id === weighingProduct.id);
      if (weighingMode === 'edit') {
        return prev.map(item => item.id === weighingProduct.id ? { ...item, quantity: weight } : item);
      }
      if (exists) {
        return prev.map(item => item.id === weighingProduct.id ? { ...item, quantity: item.quantity + weight } : item);
      }
      return [...prev, { ...weighingProduct, unitType: 'kg', quantity: weight }];
    });
    setWeighingProduct(null);
    setManualWeight('');
  };

  const addToCart = (
    product: Product
  ) => {
    if (loadedWebOrder) {
      alert(
        'Este pedido web está bloqueado para evitar modificar sus productos.'
      );
      return;
    }

    if (product.active === false) {
      alert('Este producto está desactivado y no se puede vender.');
      return;
    }

    if (product.stock <= 0) {
      alert('Este producto no tiene existencias disponibles.');
      return;
    }

    if (product.unitType === 'kg') {
      openManualWeighing(product, 'add');
      return;
    }

    setCart(prev => {
      const existing =
        prev.find(
          item =>
            item.id ===
            product.id
        );

      if (existing) {
        if (
          existing.quantity >=
          product.stock
        ) {
          alert(
            'Stock límite alcanzado.'
          );

          return prev;
        }

        return prev.map(
          item =>
            item.id ===
            product.id
              ? {
                  ...item,
                  quantity:
                    item.quantity +
                    1
                }
              : item
        );
      }

      return [
        ...prev,
        {
          ...product,
          quantity: 1
        }
      ];
    });
  };

  const processBarcodeScan = () => {
    const code = scannerCode.trim();
    if (!code) return;

    const product = products.find(
      item => String(item.barcode || '').trim().toLowerCase() === code.toLowerCase()
    );

    if (!product) {
      setScannerFeedback(`Código no registrado: ${code}`);
      setScannerCode('');
      alert(`El código ${code} no está asignado a ningún producto.`);
      return;
    }

    if (product.active === false) {
      setScannerFeedback(`Producto desactivado: ${product.name}`);
      setScannerCode('');
      alert(`El producto "${product.name}" está desactivado.`);
      return;
    }

    setScannerFeedback(
      scannerTestMode
        ? `Lectura correcta: ${product.name} · ${code}`
        : `Código reconocido: ${product.name}`
    );

    if (!scannerTestMode) addToCart(product);
    setScannerCode('');
  };

  const updateCartQuantity = (
    id: number,
    delta: number
  ) => {
    if (loadedWebOrder) {
      alert(
        'Este pedido web está bloqueado para evitar modificar sus productos.'
      );
      return;
    }

    const cartProduct = cart.find(item => item.id === id);
    if (cartProduct?.unitType === 'kg') {
      const product = products.find(p => p.id === id) || cartProduct;
      openManualWeighing(product, 'edit', cartProduct.quantity.toString());
      return;
    }

    setCart(prev =>
      prev
        .map(item => {
          if (item.id === id) {
            const newQty =
              item.quantity +
              delta;

            if (newQty <= 0) {
              return null;
            }

            const prod =
              products.find(
                p =>
                  p.id === id
              );

            if (
              prod &&
              newQty >
                prod.stock
            ) {
              alert(
                'Stock insuficiente.'
              );

              return item;
            }

            return {
              ...item,
              quantity: newQty
            };
          }

          return item;
        })
        .filter(
          Boolean
        ) as CartItem[]
    );
  };

  const removeFromCart = (
    id: number
  ) => {
    if (loadedWebOrder) {
      alert(
        'Este pedido web está bloqueado para evitar modificar sus productos.'
      );
      return;
    }

    setCart(prev =>
      prev.filter(
        item =>
          item.id !== id
      )
    );
  };

  /* ============================================================
     TOTALES
  ============================================================ */

  const calculatedSubtotalUSD =
    cart.reduce(
      (acc, item) =>
        acc +
        item.price *
          item.quantity,
      0
    );

  const calculatedIvaUSD =
    cart.reduce(
      (acc, item) =>
        acc +
        (item.taxable
          ? item.price *
            item.quantity *
            IVA_RATE
          : 0),
      0
    );

  const subtotalUSD =
    loadedWebOrder
      ? Number(
          loadedWebOrder.subtotalUSD
        ) || 0
      : calculatedSubtotalUSD;

  const ivaUSD =
    loadedWebOrder
      ? 0
      : calculatedIvaUSD;

  const totalUSD =
    loadedWebOrder
      ? Number(
          loadedWebOrder.totalUSD
        ) || 0
      : subtotalUSD + ivaUSD;

  const totalBs =
    loadedWebOrder
      ? Number(
          loadedWebOrder.totalBs
        ) || 0
      : totalUSD * exchangeRate;

  const effectiveExchangeRate =
    loadedWebOrder
      ? Number(
          loadedWebOrder.exchangeRate
        ) ||
        exchangeRate
      : exchangeRate;

  const totalSalesTodayUSD =
    salesHistory.reduce(
      (acc, s) =>
        acc + s.totalUSD,
      0
    );

  const totalTransactionsCount =
    salesHistory.length;

  /* ============================================================
     ANALISIS GERENCIAL DE REPORTES
     Todos los indicadores utilizan el mismo período filtrado.
  ============================================================ */

  const reportSales = salesHistory.filter(sale => {
    const rawDate = sale.created_at || sale.date;
    const saleDate = rawDate ? new Date(rawDate) : null;
    if (!saleDate || Number.isNaN(saleDate.getTime())) return false;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    if (reportFilterPeriod === 'all') return true;
    if (reportFilterPeriod === 'today') return saleDate >= startOfToday;
    if (reportFilterPeriod === 'week') {
      const start = new Date(startOfToday);
      start.setDate(start.getDate() - 6);
      return saleDate >= start && saleDate <= now;
    }
    if (reportFilterPeriod === 'month') {
      const start = new Date(startOfToday);
      start.setDate(start.getDate() - 29);
      return saleDate >= start && saleDate <= now;
    }
    if (reportFilterPeriod === 'currentMonth') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return saleDate >= start && saleDate <= now;
    }
    if (reportFilterPeriod === 'previousMonth') {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 1);
      return saleDate >= start && saleDate < end;
    }
    if (reportFilterPeriod === 'custom') {
      if (!reportStartDate || !reportEndDate) return false;
      const start = new Date(`${reportStartDate}T00:00:00`);
      const end = new Date(`${reportEndDate}T23:59:59.999`);
      return !Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && saleDate >= start && saleDate <= end;
    }
    return true;
  });

  const reportTotalUSD = reportSales.reduce((sum, sale) => sum + Number(sale.totalUSD || 0), 0);
  const reportTotalBs = reportSales.reduce((sum, sale) => sum + Number(sale.totalBs || 0), 0);
  const reportAverageTicket = reportSales.length ? reportTotalUSD / reportSales.length : 0;

  const getReportItemValues = (item: any) => {
    const quantity = Number(item?.quantity ?? item?.qty ?? 0);
    const unitPrice = Number(item?.price_at_sale ?? item?.priceAtSale ?? item?.price ?? item?.unit_price ?? 0);
    const costValue = item?.cost_at_sale ?? item?.cost_price_at_sale ?? item?.costPrice ?? item?.cost_price;
    const hasCost = costValue !== undefined && costValue !== null && costValue !== '' && Number.isFinite(Number(costValue));
    return { quantity, unitPrice, unitCost: hasCost ? Number(costValue) : 0, hasCost };
  };

  const reportItemRows = reportSales.flatMap(sale =>
    (Array.isArray(sale.items) ? sale.items : []).map((item: any) => ({
      sale,
      item,
      ...getReportItemValues(item),
      name: String(item?.name ?? item?.product_name ?? 'Producto sin nombre')
    }))
  );
  const reportHasProductDetails = reportItemRows.length > 0;
  const reportHasCompleteCosts = reportHasProductDetails && reportItemRows.every(row => row.hasCost);
  const reportGrossProfit = reportHasCompleteCosts
    ? reportItemRows.reduce((sum, row) => sum + (row.unitPrice - row.unitCost) * row.quantity, 0)
    : null;
  const reportCostOfGoods = reportHasCompleteCosts
    ? reportItemRows.reduce((sum, row) => sum + row.unitCost * row.quantity, 0)
    : null;

  const reportProductsByUnits = Object.values(reportItemRows.reduce((acc: Record<string, any>, row) => {
    const key = row.name;
    if (!acc[key]) acc[key] = { name: key, units: 0, revenue: 0 };
    acc[key].units += row.quantity;
    acc[key].revenue += row.unitPrice * row.quantity;
    return acc;
  }, {})).sort((a: any, b: any) => b.units - a.units).slice(0, 8);

  const reportProductsByProfit = Object.values(reportItemRows.filter(row => row.hasCost).reduce((acc: Record<string, any>, row) => {
    const key = row.name;
    if (!acc[key]) acc[key] = { name: key, profit: 0, units: 0 };
    acc[key].profit += (row.unitPrice - row.unitCost) * row.quantity;
    acc[key].units += row.quantity;
    return acc;
  }, {})).sort((a: any, b: any) => b.profit - a.profit).slice(0, 8);

  const reportCurrencyStats = reportSales.reduce((acc: Record<string, number>, sale) => {
    const method = String(sale.paymentMethod || '');
    const currency = method === 'Efectivo USD' ? 'USD' : method === 'Efectivo Bs' ? 'Bs' : 'No especificada en el registro';
    acc[currency] = (acc[currency] || 0) + 1;
    return acc;
  }, {});

  const reportPaymentStats = Object.values(reportSales.reduce((acc: Record<string, any>, sale) => {
    const method = String(sale.paymentMethod || 'No especificado');
    if (!acc[method]) acc[method] = { method, transactions: 0, amountUSD: 0, amountBs: 0 };
    acc[method].transactions += 1;
    acc[method].amountUSD += Number(sale.totalUSD || 0);
    acc[method].amountBs += Number(sale.totalBs || 0);
    return acc;
  }, {})).sort((a: any, b: any) => b.transactions - a.transactions);

  const reportDailySales = Object.values(reportSales.reduce((acc: Record<string, any>, sale) => {
    const date = new Date(sale.created_at || sale.date);
    const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
    if (!acc[key]) acc[key] = { sort: date.getTime(), date: date.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' }), total: 0 };
    acc[key].total += Number(sale.totalUSD || 0);
    return acc;
  }, {})).sort((a: any, b: any) => a.sort - b.sort).slice(-14);

  const lowStockCount =
    products.filter(
      p => p.stock <= 5
    ).length;

  /* ============================================================
     CHECKOUT
  ============================================================ */

  const handleCheckout =
    async (
      e: React.FormEvent
    ) => {
      e.preventDefault();

      if (cart.length === 0) {
        return;
      }

      const userId =
        authenticatedUserId;

      if (
        !Number.isInteger(
          userId
        ) ||
        userId <= 0
      ) {
        alert(
          'No se pudo identificar correctamente al usuario actual.'
        );
        return;
      }

      if (!activeRegisterId) {
        alert(
          'No hay una caja abierta. Abra una caja antes de registrar la venta.'
        );

        setIsCashOpen(false);
        setShowOpenCashModal(
          true
        );
        setIsCheckoutModalOpen(
          false
        );

        return;
      }

      try {
        const cashRes =
          await fetch(
            `/api/cash?userId=${userId}`,
            {
              method: 'GET',
              cache: 'no-store'
            }
          );

        const cashData =
          await readJson(
            cashRes
          );

        if (
          !cashRes.ok ||
          !cashData.success ||
          !cashData.isOpen ||
          !cashData.register
        ) {
          setIsCashOpen(false);
          setActiveRegisterId(
            null
          );

          setIsCheckoutModalOpen(
            false
          );

          setShowOpenCashModal(
            true
          );

          alert(
            'La caja ya no se encuentra abierta. Abra nuevamente una caja para continuar.'
          );

          return;
        }

        const databaseRegisterId =
          Number(
            cashData.register.id
          );

        if (
          !Number.isInteger(
            databaseRegisterId
          ) ||
          databaseRegisterId <= 0
        ) {
          alert(
            'La caja abierta no tiene un ID válido.'
          );

          return;
        }

        setActiveRegisterId(
          databaseRegisterId
        );

        /* ======================================================
           VALIDAR PAGO
        ====================================================== */

        const givenUSD =
          parseFloat(
            cashGivenUSD ||
              '0'
          );

        let changeUSD = 0;
        let changeBs = 0;
        let effectivePaymentMethod: PaymentMethodType = paymentMethod;

        const paymentParts: Array<{
          method: string;
          currency: 'USD' | 'VES';
          amount: number;
          amount_usd?: number;
          exchange_rate?: number;
        }> = [];

        if (isMixedPayment) {
          const usdCash = Number(mixedCashUSD || 0);
          const bsCash = Number(mixedCashBs || 0);
          const pagoMovilBs = Number(mixedPagoMovilBs || 0);
          const zelleUSD = Number(mixedZelleUSD || 0);
          const binanceUSD = Number(mixedBinanceUSD || 0);

          const enteredAmounts = [
            usdCash, bsCash, pagoMovilBs, zelleUSD, binanceUSD
          ];

          if (
            enteredAmounts.some(
              amount => !Number.isFinite(amount) || amount < 0
            )
          ) {
            alert('Verifique los montos del pago mixto.');
            return;
          }

          if (effectiveExchangeRate <= 0) {
            alert('La tasa de cambio debe ser mayor que cero para usar bolívares.');
            return;
          }

          const debitCardBs = Number(
            mixedDebitCardBs || 0
          );

          const creditCardBs = Number(
            mixedCreditCardBs || 0
          );

          if (
            !Number.isFinite(debitCardBs) ||
            !Number.isFinite(creditCardBs) ||
            debitCardBs < 0 ||
            creditCardBs < 0
          ) {
            alert('Los montos de tarjetas no son válidos.');
            return;
          }

          if (usdCash > 0) {
            paymentParts.push({
              method: 'Efectivo USD',
              currency: 'USD',
              amount: usdCash
            });
          }
          if (bsCash > 0) {
            paymentParts.push({
              method: 'Efectivo Bs',
              currency: 'VES',
              amount: bsCash
            });
          }
          if (pagoMovilBs > 0) {
            paymentParts.push({
              method: 'Pago Móvil',
              currency: 'VES',
              amount: pagoMovilBs
            });
          }
          if (zelleUSD > 0) {
            paymentParts.push({
              method: 'Zelle',
              currency: 'USD',
              amount: zelleUSD
            });
          }
          if (binanceUSD > 0) {
            paymentParts.push({
              method: 'Binance Pay',
              currency: 'USD',
              amount: binanceUSD
            });
          }

          if (debitCardBs > 0) {
            paymentParts.push({
              method: 'Tarjetas de débito',
              currency: 'VES',
              amount: debitCardBs,
              amount_usd: debitCardBs / effectiveExchangeRate,
              exchange_rate: effectiveExchangeRate
            });
          }

          if (creditCardBs > 0) {
            paymentParts.push({
              method: 'Tarjetas de crédito',
              currency: 'VES',
              amount: creditCardBs,
              amount_usd: creditCardBs / effectiveExchangeRate,
              exchange_rate: effectiveExchangeRate
            });
          }

          const paidUSD = usdCash + zelleUSD + binanceUSD +
            (bsCash + pagoMovilBs) / effectiveExchangeRate +
            (debitCardBs + creditCardBs) / effectiveExchangeRate;

          if (paymentParts.length < 2) {
            alert('Seleccione al menos dos formas de pago para un pago mixto.');
            return;
          }

          if (Math.abs(paidUSD - totalUSD) > 0.02) {
            alert(
              `El pago no cuadra con el total. Recibido: $${paidUSD.toFixed(2)}; total: $${totalUSD.toFixed(2)}. Ajuste los montos.`
            );
            return;
          }

          effectivePaymentMethod = 'Pago mixto';
        } else {
          if (paymentMethod === 'Efectivo USD') {
            if (givenUSD < totalUSD) {
              alert('El monto entregado es menor al total.');
              return;
            }

            changeUSD = givenUSD - totalUSD;
            changeBs = changeUSD * effectiveExchangeRate;
          }

          const cardPayment =
            paymentMethod === 'Tarjetas de débito' ||
            paymentMethod === 'Tarjetas de crédito';

          if (cardPayment) {
            paymentParts.push({
              method: paymentMethod,
              currency: 'VES',
              amount: totalBs,
              amount_usd: totalBs / effectiveExchangeRate,
              exchange_rate: effectiveExchangeRate
            });
          } else {
            const legacyPaymentParts: Record<string, { currency: 'USD' | 'VES'; amount: number }> = {
              'Efectivo USD': { currency: 'USD', amount: givenUSD },
              'Efectivo Bs': { currency: 'VES', amount: totalBs },
              'Pago Móvil': { currency: 'VES', amount: totalBs },
              'Zelle': { currency: 'USD', amount: totalUSD },
              'Binance Pay': { currency: 'USD', amount: totalUSD },
              'Crédito / Fiado': { currency: 'USD', amount: totalUSD }
            };
            const part = legacyPaymentParts[paymentMethod];
            if (part) {
              paymentParts.push({
                method: paymentMethod,
                currency: part.currency,
                amount: part.amount
              });
            }
          }
        }

        if (
          effectivePaymentMethod ===
            'Crédito / Fiado' &&
          !clientName.trim()
        ) {
          alert(
            'Especifique el nombre del cliente para ventas a crédito.'
          );

          return;
        }

        /* ======================================================
           PREPARAR VENTA
        ====================================================== */

        const salePayload = {
          items: cart,

          subtotalUSD,
          ivaUSD,
          totalUSD,
          totalBs,

          exchangeRate:
            effectiveExchangeRate,

          paymentMethod: effectivePaymentMethod,
          payments: paymentParts,
          changeUSD,

          clientName:
            clientName ||
            'Cliente Genérico',

          clientPhone:
            clientPhone || '',

          clientDocument:
            clientDocument || '',

          created_at:
            new Date().toISOString(),

          cashRegisterId:
            databaseRegisterId,

          cash_register_id:
            databaseRegisterId,

          userId,

          webOrderId:
            loadedWebOrder?.id ||
            null
        };

        /* ======================================================
           REGISTRAR VENTA
        ====================================================== */

        const res =
          await fetch(
            '/api/sales',
            {
              method: 'POST',
              headers: {
                'Content-Type':
                  'application/json'
              },
              body: JSON.stringify(
                salePayload
              )
            }
          );

        const data =
          await readJson(res);

        if (
          !res.ok ||
          !data.success
        ) {
          alert(
            'Error: ' +
              (data.error ||
                data.message ||
                'No se pudo registrar la venta.')
          );

          return;
        }

        /* ======================================================
           REGISTRO LOCAL
        ====================================================== */

        const newSaleRecord: SaleRecord =
          {
            id: Number(
              data.saleId
            ),

            date:
              new Date().toLocaleString(),

            items: [...cart],

            subtotalUSD,
            ivaUSD,
            totalUSD,
            totalBs,

            exchangeRate:
              effectiveExchangeRate,

            paymentMethod: effectivePaymentMethod,
            changeUSD,

            clientName:
              clientName ||
              'Cliente Genérico',

            clientDocument: clientDocument || '',
            clientPhone: clientPhone || '',

            created_at:
              new Date().toISOString(),

            cashRegisterId:
              databaseRegisterId
          };

        setSalesHistory(prev => [
          newSaleRecord,
          ...prev
        ]);

        setLastPrintedSale(
          newSaleRecord
        );

        /* ======================================================
           CRÉDITO
        ====================================================== */

        if (effectivePaymentMethod === 'Crédito / Fiado') {
          await loadCredits();
        }

        /* ======================================================
           IMPORTANTE:
           /api/sales YA DESCUENTA EL STOCK.
        ====================================================== */

        const prodRes =
          await fetch(
            '/api/products',
            {
              cache: 'no-store'
            }
          );

        const prodData =
          await prodRes.json();

        if (
          Array.isArray(
            prodData
          )
        ) {
          setProducts(
            prodData
          );
        }

        /* ======================================================
           ÉXITO
        ====================================================== */

        setSuccessModalData({
          isOpen: true,

          changeUSD,

          changeBs,

          isCredit:
            effectivePaymentMethod ===
            'Crédito / Fiado',

          clientName:
            clientName ||
            undefined
        });

        setCart([]);

        setLoadedWebOrder(
          null
        );

        setIsCheckoutModalOpen(
          false
        );

        setCashGivenUSD('');
        setIsMixedPayment(false);
        setMixedCashUSD('');
        setMixedCashBs('');
        setMixedPagoMovilBs('');
        setMixedZelleUSD('');
        setMixedBinanceUSD('');
        setMixedDebitCardBs('');
        setMixedCreditCardBs('');
        setClientName('');
        setClientPhone('');
        setClientDocument('');
      } catch (err) {
        console.error(
          'Error procesando venta:',
          err
        );

        alert(
          'Error procesando la venta. Verifique que la caja siga abierta.'
        );
      }
    };

  /* ============================================
     CÁLCULO AUTOMÁTICO DE PRECIO DE VENTA
     Margen calculado sobre el costo de compra.
  ============================================ */

  const parseMoney = (value: string | number) => {
    const parsed = Number(
      String(value ?? '').trim().replace(',', '.')
    );

    return Number.isFinite(parsed) ? parsed : 0;
  };

  const calculateSellingPrice = (
    cost: string | number,
    margin: string | number
  ) => {
    const finalCost = parseMoney(cost);
    const finalMargin = parseMoney(margin);

    return Number(
      (finalCost * (1 + finalMargin / 100)).toFixed(2)
    );
  };

  const calculatedNewPrice = calculateSellingPrice(
    newCostPrice,
    newProfitMargin
  );

  const calculatedEditPrice = calculateSellingPrice(
    editCostPrice,
    editProfitMargin
  );

  /* ============================================================
     PRODUCTOS
  ============================================================ */

  const handleAddProduct = async (
    e: React.FormEvent
  ) => {
    e.preventDefault();

    try {
      const finalCost = parseMoney(newCostPrice);
      const finalMargin = parseMoney(newProfitMargin);
      const finalPrice = calculateSellingPrice(
        finalCost,
        finalMargin
      );

      if (!newName.trim()) {
        alert('Introduce el nombre del producto.');
        return;
      }

      if (finalCost <= 0) {
        alert('Introduce un costo de compra válido.');
        return;
      }

      if (finalMargin < 0) {
        alert('El porcentaje de ganancia no puede ser negativo.');
        return;
      }

      if (finalPrice <= 0) {
        alert('No se pudo calcular el precio de venta.');
        return;
      }

      const response = await fetch('/api/products', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: newName.trim(),
          costPrice: finalCost,
          profitMargin: finalMargin,
          price: finalPrice,
          category: newCategory,
          description: newDescription,
          taxable: newTaxable,
          stock: Number(newStock),
          unitType: newUnitType,
          image: newImage,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || 'No se pudo registrar el producto.'
        );
      }

      alert(
        '¡Producto creado exitosamente!'
      );

      setNewName('');
      setNewCostPrice('');
      setNewProfitMargin('');
      setNewPrice('');
      setNewStock('');
      setNewUnitType('unit');
      setNewBarcode('');
      setNewImage('');
      setNewDescription('');
      setSelectedFileName('');

      const prodRes =
        await fetch(
          '/api/products',
          {
            cache: 'no-store'
          }
        );

      const prodData =
        await prodRes.json();

      if (
        Array.isArray(
          prodData
        )
      ) {
        setProducts(
          prodData
        );
      }
    } catch (err: any) {
      console.error(err);

      alert(
        err?.message ||
          'Error de red al crear el producto.'
      );
    }
  };

  const handleRestock = async (
    e: React.FormEvent
  ) => {
    e.preventDefault();

    if (
      !selectedProductForRestock ||
      !restockAmount
    ) {
      return;
    }

    const qty = Number(restockAmount.replace(',', '.'));

    if (
      !Number.isFinite(qty) ||
      qty <= 0 ||
      (selectedProductForRestock.unitType !== 'kg' && !Number.isInteger(qty))
    ) {
      return;
    }

    try {
      const res =
        await fetch(
          `/api/products/${selectedProductForRestock.id}`,
          {
            method: 'PUT',
            headers: {
              'Content-Type':
                'application/json'
            },
            body: JSON.stringify({
              stock: selectedProductForRestock.stock + qty
            })
          }
        );

      if (res.ok) {
        alert(
          '¡Inventario reabastecido!'
        );

        setIsRestockModalOpen(
          false
        );

        setSelectedProductForRestock(
          null
        );

        setRestockAmount('');

        const prodRes =
          await fetch(
            '/api/products',
            {
              cache: 'no-store'
            }
          );

        const prodData =
          await prodRes.json();

        if (
          Array.isArray(
            prodData
          )
        ) {
          setProducts(
            prodData
          );
        }
      } else {
        const data =
          await res
            .json()
            .catch(
              () => ({})
            );

        alert(
          'Error: ' +
            (data.error ||
              'No se pudo actualizar el inventario.')
        );
      }
    } catch (err) {
      console.error(err);

      alert(
        'Error de red al actualizar inventario.'
      );
    }
  };

  const openEditModal = (
    product: Product
  ) => {
    setEditingProduct(
      product
    );

    setEditName(
      product.name
    );

    setEditPrice(
      product.price.toString()
    );

    setEditCostPrice(
      product.costPrice
        ? product.costPrice.toString()
        : ''
    );

    const derivedMargin =
      product.profitMargin !== undefined && product.profitMargin !== null
        ? product.profitMargin
        : product.costPrice > 0 && product.price > 0
          ? Number((((product.price - product.costPrice) / product.costPrice) * 100).toFixed(2))
          : 0;

    setEditProfitMargin(
      String(derivedMargin)
    );

    setEditStock(
      product.stock.toString()
    );

    setEditUnitType(product.unitType === 'kg' ? 'kg' : 'unit');
    setEditBarcode(product.barcode || '');

    setEditCategory(
      product.category
    );

    setEditImage(
      product.image || ''
    );

    setEditDescription(
      product.description || ''
    );

    setEditTaxable(Boolean(product.taxable));

    setIsEditModalOpen(
      true
    );
  };

  const handleUpdateProduct =
    async (
      e: React.FormEvent
    ) => {
      e.preventDefault();

      if (
        !editingProduct ||
        !editName ||
        editStock.trim() === ''
      ) {
        return;
      }

      const finalCost = parseMoney(editCostPrice);
      const finalMargin = parseMoney(editProfitMargin);
      const finalPrice = calculateSellingPrice(
        finalCost,
        finalMargin
      );

      try {
        const res =
          await fetch(
            `/api/products/${editingProduct.id}`,
            {
              method: 'PUT',
              headers: {
                'Content-Type':
                  'application/json'
              },
              body: JSON.stringify({
                ...editingProduct,
                name: editName,
                price: finalPrice,
                costPrice: finalCost,
                profitMargin: finalMargin,
                stock: Number(editStock),
                unitType: editUnitType,
                barcode: editingProduct.barcode,
                category: editCategory,
                image: editImage,
                description: editDescription,
                taxable: editTaxable,
              })
            }
          );

        if (res.ok) {
          alert(
            '¡Producto actualizado con éxito!'
          );

          setIsEditModalOpen(
            false
          );

          setEditingProduct(
            null
          );

          const prodRes =
            await fetch(
              '/api/products',
              {
                cache: 'no-store'
              }
            );

          const prodData =
            await prodRes.json();

          if (
            Array.isArray(
              prodData
            )
          ) {
            setProducts(
              prodData
            );
          }
        } else {
          const data =
            await res
              .json()
              .catch(
                () => ({})
              );

          alert(
            'Error: ' +
              (data.error ||
                'No se pudo actualizar el producto.')
          );
        }
      } catch (err) {
        console.error(err);

        alert(
          'Error de red al actualizar.'
        );
      }
    };

  const handleDeleteProduct =
    async (
      productId: number,
      productName: string
    ) => {
      if (
        !confirm(
          `¿Estás seguro de que deseas eliminar el producto "${productName}"?`
        )
      ) {
        return;
      }

      try {
        const res =
          await fetch(
            `/api/products/${productId}`,
            {
              method: 'DELETE'
            }
          );

        if (res.ok) {
          alert(
            '¡Producto eliminado correctamente!'
          );

          const prodRes =
            await fetch(
              '/api/products',
              {
                cache: 'no-store'
              }
            );

          const prodData =
            await prodRes.json();

          if (
            Array.isArray(
              prodData
            )
          ) {
            setProducts(
              prodData
            );
          }
        } else {
          const data =
            await res
              .json()
              .catch(
                () => ({})
              );

          alert(
            data.error ||
              'No se pudo eliminar el producto.'
          );
        }
      } catch (err) {
        console.error(err);

        alert(
          'Error de red al eliminar.'
        );
      }
    };

  const handleToggleProductActive = async (product: Product) => {
    const currentlyActive = product.active !== false;
    const nextActive = !currentlyActive;

    const confirmed = confirm(
      nextActive
        ? `¿Deseas reactivar "${product.name}"?`
        : `¿Deseas desactivar "${product.name}"? Ya no estará disponible para nuevas ventas.`
    );

    if (!confirmed) return;

    try {
      const res = await fetch(`/api/products/${product.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          active: nextActive,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        alert(data.error || 'No se pudo cambiar el estado del producto.');
        return;
      }

      const prodRes = await fetch('/api/products', {
        cache: 'no-store',
      });

      const prodData = await prodRes.json();

      if (Array.isArray(prodData)) {
        setProducts(prodData);
      }

      alert(
        nextActive
          ? 'Producto reactivado correctamente.'
          : 'Producto desactivado correctamente.'
      );
    } catch (error) {
      console.error('Error cambiando estado del producto:', error);
      alert('Error de red al actualizar el estado del producto.');
    }
  };

  /* ============================================================
     CUENTAS POR PAGAR
  ============================================================ */

  const handleAddPayable = (
    e: React.FormEvent
  ) => {
    e.preventDefault();

    if (
      !newProviderName ||
      !newPayableAmountUSD
    ) {
      return;
    }

    const amountUSD =
      parseFloat(
        newPayableAmountUSD
      );

    const newPayable:
      PayableAccount = {
        id: Date.now(),

        providerName:
          newProviderName,

        providerDocument:
          newProviderDoc ||
          'N/A',

        description:
          newPayableDesc ||
          'Compra mercancía',

        totalDebtUSD:
          amountUSD,

        totalDebtBs:
          amountUSD *
          exchangeRate,

        dueDate:
          newDueDate ||
          new Date()
            .toLocaleDateString(),

        date:
          new Date()
            .toLocaleDateString(),

        status:
          'Pendiente'
      };

    setPayables(prev => [
      newPayable,
      ...prev
    ]);

    setNewProviderName('');
    setNewProviderDoc('');
    setNewPayableDesc('');
    setNewPayableAmountUSD('');
    setNewDueDate('');

    alert(
      '¡Cuenta por pagar registrada!'
    );
  };

  /* ============================================================
     FILTROS
  ============================================================ */

  const filteredProducts =
    products.filter(p => {
      const isActive = p.active !== false;

      const matchesSearch =
        p.name
          .toLowerCase()
          .includes(
            searchTerm.toLowerCase()
          ) ||
        p.category
          .toLowerCase()
          .includes(
            searchTerm.toLowerCase()
          ) ||
        String(p.barcode || '')
          .toLowerCase()
          .includes(searchTerm.toLowerCase());

      const matchesCategory =
        selectedCategory ===
          'Todos' ||
        p.category ===
          selectedCategory;

      return (
        isActive &&
        matchesSearch &&
        matchesCategory
      );
    });

  const categories = [
    'Todos',
    ...categoriesList
  ];

  /* ============================================================
     MOUNT
  ============================================================ */

  if (!isMounted) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-800 text-sm font-bold">
        Cargando POS Enterprise...
      </div>
    );
  }

  /* ============================================================
     RENDER
  ============================================================ */

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-slate-50 to-blue-50/70 text-slate-800 flex flex-col relative font-sans overflow-x-hidden">

      {/* ======================================================
          HEADER
      ====================================================== */}

      <header className="bg-slate-950 text-white border-b border-blue-400/30 sticky top-0 z-30 px-3 sm:px-6 py-3 sm:py-4 flex flex-wrap justify-between items-center gap-3 sm:gap-4 shadow-[0_8px_30px_rgba(15,23,42,0.18)]">
        <div className="flex items-center gap-2 sm:gap-4 min-w-0">
          <div
            className="bg-gradient-to-br from-cyan-400 to-blue-600 text-white p-2.5 rounded-2xl font-black text-sm shadow-lg shadow-cyan-500/20 cursor-pointer ring-1 ring-white/20"
            onClick={() =>
              handleTabChange(
                'welcome'
              )
            }
          >
            ⚡ POS
          </div>

          <div>
            <h1 className="text-sm font-black text-white tracking-wide">
              Enterprise Suite
            </h1>

            <p className="text-[10px] text-slate-400 font-semibold tracking-wide">
              Sistema de Gestión Comercial
            </p>
          </div>

          <div className="hidden sm:flex items-center bg-blue-500/10 border border-blue-400/25 rounded-xl px-3 py-1.5 text-xs font-bold text-cyan-300">
            BCV: Bs.{' '}
            {exchangeRate.toFixed(
              2
            )}{' '}
            / $1
          </div>
        </div>

        {/* NAVEGACIÓN */}

        <nav aria-label="Navegación principal" className="order-3 sm:order-none w-full sm:w-auto min-w-0 flex items-center gap-1.5 bg-slate-900 p-1.5 rounded-2xl text-xs font-bold border border-white/10 shadow-inner overflow-x-auto overscroll-x-contain whitespace-nowrap sm:max-w-full">
          <button
            onClick={() =>
              handleTabChange(
                'welcome'
              )
            }
            className={`shrink-0 min-h-9 px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-xl transition ${
              activeTab ===
              'welcome'
                ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-md shadow-blue-950/30 ring-1 ring-white/10'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            🏠 Inicio
          </button>

          {userPermissions.includes(
            'view_pos'
          ) && (
            <button
              onClick={() =>
                handleTabChange(
                  'pos'
                )
              }
              className={`shrink-0 min-h-9 px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-xl transition ${
                activeTab === 'pos'
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-md shadow-blue-950/30 ring-1 ring-white/10'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              🛒 POS Caja
            </button>
          )}

          {userPermissions.includes(
            'view_inventory'
          ) && (
            <button
              onClick={() =>
                handleTabChange(
                  'inventory'
                )
              }
              className={`shrink-0 min-h-9 px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-xl transition ${
                activeTab ===
                'inventory'
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-md shadow-blue-950/30 ring-1 ring-white/10'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              📦 Inventario
            </button>
          )}

          {userPermissions.includes(
            'view_reports'
          ) && (
            <button
              onClick={() =>
                handleTabChange(
                  'reports'
                )
              }
              className={`shrink-0 min-h-9 px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-xl transition ${
                activeTab ===
                'reports'
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-md shadow-blue-950/30 ring-1 ring-white/10'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              📊 Reportes
            </button>
          )}

          {(
            userPermissions.includes(
              'view_credits'
            ) ||
            userPermissions.includes(
              'view_payables'
            ) ||
            userPermissions.includes(
              'manage_roles'
            )
          ) && (
            <button
              onClick={() =>
                handleTabChange(
                  'accounts'
                )
              }
              className={`shrink-0 min-h-9 px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-xl transition ${
                activeTab ===
                'accounts'
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-md shadow-blue-950/30 ring-1 ring-white/10'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              📑 Finanzas
            </button>
          )}

          {userPermissions.includes(
            'view_pos'
          ) && (
            <button
              onClick={() =>
                handleTabChange(
                  'customers'
                )
              }
              className={`shrink-0 min-h-9 px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-bold transition ${
                activeTab ===
                'customers'
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-md shadow-blue-950/30 ring-1 ring-white/10'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              👥 Clientes
            </button>
          )}

          {userPermissions.includes(
            'manage_roles'
          ) && (
            <button
              onClick={() =>
                handleTabChange(
                  'roles'
                )
              }
              className={`shrink-0 min-h-9 px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-xl transition ${
                activeTab ===
                'roles'
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-md shadow-blue-950/30 ring-1 ring-white/10'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              🔐 Roles
            </button>
          )}
        </nav>

        {/* CAJA / USUARIO */}

        <div className="w-full sm:w-auto flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-end gap-2 sm:gap-3">
          {isCashOpen && (
            <button
              onClick={() =>
                setShowCloseCashModal(
                  true
                )
              }
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold px-3.5 py-2.5 rounded-xl text-xs transition shadow-md shadow-amber-950/20 flex items-center gap-1.5 min-h-10"
            >
              🔒 Arqueo / Cerrar Caja
            </button>
          )}

          <div className="min-w-0 flex items-center gap-2 sm:gap-3 bg-white/5 border border-white/10 px-2.5 sm:px-3 py-2 rounded-2xl">
            <div className="text-right">
              <div className="text-xs font-bold text-white">
                {currentUserObj?.name ||
                  currentUsername}
              </div>

              <div className="text-[10px] text-cyan-300 font-semibold">
                {currentRoleObj?.name ||
                  'Operador'}
              </div>
            </div>

            <select
              value={
                currentUsername
              }
              onChange={e =>
                setCurrentUsername(
                  e.target.value
                )
              }
              className="max-w-[140px] bg-slate-900 border border-white/15 rounded-xl px-2 py-2 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-cyan-400/60"
            >
              {usersList.map(
                (u: any) => (
                  <option
                    key={
                      u.id ||
                      u.username
                    }
                    value={
                      u.username ||
                      u.name
                    }
                  >
                    {u.name ||
                      u.username}
                  </option>
                )
              )}
            </select>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="min-h-10 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-extrabold text-rose-200 transition hover:bg-rose-500/20 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoggingOut ? 'Cerrando…' : '↪ Cerrar sesión'}
          </button>
        </div>
      </header>

      {/* ======================================================
          MAIN
      ====================================================== */}

      <main className="flex-1 p-3 sm:p-6 lg:p-8 max-w-[1440px] mx-auto w-full min-w-0 space-y-4 sm:space-y-6">

        {/* ====================================================
            BIENVENIDA
        ==================================================== */}

        {activeTab ===
          'welcome' && (
          <div className="space-y-6 py-6 animate-fadeIn">
            <div className="bg-white border border-slate-200/80 rounded-3xl p-8 shadow-sm text-center space-y-4 max-w-2xl mx-auto">
              <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-3xl flex items-center justify-center text-2xl mx-auto font-bold shadow-xs">
                ⚡
              </div>

              <div className="space-y-1">
                <h2 className="text-2xl font-black text-slate-900">
                  ¡Bienvenido al Sistema Enterprise!
                </h2>

                <p className="text-xs text-slate-500">
                  Selecciona el módulo con el que deseas trabajar hoy o consulta tus accesos rápidos a continuación.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4">
                {userPermissions.includes(
                  'view_pos'
                ) && (
                  <button
                    onClick={() =>
                      handleTabChange(
                        'pos'
                      )
                    }
                    className="bg-blue-600 hover:bg-blue-500 text-white font-bold p-4 rounded-2xl text-xs shadow-sm transition flex flex-col items-center justify-center gap-2"
                  >
                    <span className="text-lg">
                      🛒
                    </span>

                    <span>
                      POS / Caja
                    </span>
                  </button>
                )}

                {userPermissions.includes(
                  'view_inventory'
                ) && (
                  <button
                    onClick={() =>
                      handleTabChange(
                        'inventory'
                      )
                    }
                    className="bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold p-4 rounded-2xl text-xs transition flex flex-col items-center justify-center gap-2"
                  >
                    <span className="text-lg">
                      📦
                    </span>

                    <span>
                      Inventario
                    </span>
                  </button>
                )}

                {userPermissions.includes(
                  'view_reports'
                ) && (
                  <button
                    onClick={() =>
                      handleTabChange(
                        'reports'
                      )
                    }
                    className="bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold p-4 rounded-2xl text-xs transition flex flex-col items-center justify-center gap-2"
                  >
                    <span className="text-lg">
                      📊
                    </span>

                    <span>
                      Reportes
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-3xl mx-auto">
              <div className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-sm flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">
                    Ventas Registradas
                  </p>

                  <h4 className="text-lg font-black text-slate-900 mt-0.5">
                    $
                    {totalSalesTodayUSD.toFixed(
                      2
                    )}
                  </h4>
                </div>

                <div className="w-10 h-10 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center font-bold text-sm">
                  📈
                </div>
              </div>

              <div className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-sm flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">
                    Alertas de Stock
                  </p>

                  <h4 className="text-lg font-black text-amber-600 mt-0.5">
                    {lowStockCount}{' '}
                    items
                  </h4>
                </div>

                <div className="w-10 h-10 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center font-bold text-sm">
                  ⚠️
                </div>
              </div>

              <div className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-sm flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">
                    Transacciones
                  </p>

                  <h4 className="text-lg font-black text-slate-900 mt-0.5">
                    {
                      totalTransactionsCount
                    }
                  </h4>
                </div>

                <div className="w-10 h-10 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center font-bold text-sm">
                  🧾
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-sm max-w-3xl mx-auto">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">
                      💱
                    </span>

                    <h3 className="text-sm font-black text-slate-900">
                      Tasa Oficial BCV
                    </h3>
                  </div>

                  <p className="text-[10px] font-bold text-blue-600 uppercase">
                    {exchangeRateSource ===
                    'manual'
                      ? 'Manual'
                      : exchangeRateSource
                      ? exchangeRateSource
                      : 'Sin registrar'}
                  </p>

                  <p className="text-xs text-slate-500">
                    Tasa utilizada para convertir los precios USD a Bs.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-500">
                      Bs.
                    </span>

                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={
                        exchangeRate
                      }
                      onChange={e =>
                        setExchangeRate(
                          Number(
                            e.target
                              .value
                          )
                        )
                      }
                      className="w-full sm:w-36 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-black text-slate-800 focus:outline-none focus:border-blue-500 transition"
                    />

                    <span className="text-xs font-bold text-slate-500 whitespace-nowrap">
                      / $1
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={
                      handleSaveExchangeRate
                    }
                    disabled={
                      isSavingExchangeRate
                    }
                    className="bg-blue-600 hover:bg-blue-500 disabled:bg-blue-300 text-white font-bold px-4 py-2.5 rounded-xl text-xs transition shadow-sm whitespace-nowrap"
                  >
                    {isSavingExchangeRate
                      ? 'Guardando...'
                      : 'Actualizar tasa'}
                  </button>
                </div>
              </div>

              {exchangeRateMessage && (
                <div
                  className={`mt-3 text-xs font-semibold ${
                    exchangeRateMessage.includes(
                      'correctamente'
                    )
                      ? 'text-emerald-600'
                      : 'text-red-600'
                  }`}
                >
                  {
                    exchangeRateMessage
                  }
                </div>
              )}
            </div>
          </div>
        )}

        {/* ====================================================
            POS
        ==================================================== */}

        {activeTab ===
          'pos' && (
          <div className="space-y-4">

            <WebOrdersModule
              onLoadOrder={
                handleLoadWebOrder
              }
              loadedOrderId={
                loadedWebOrder?.id ||
                null
              }
            />

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-4">

                {loadedWebOrder && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <div className="text-sm font-black text-emerald-800">
                        🛍️ Pedido Web #
                        {
                          loadedWebOrder.id
                        }{' '}
                        cargado
                      </div>

                      <div className="text-[11px] text-emerald-700 mt-1">
                        Los productos están bloqueados para mantener el pedido original.
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-[10px] font-bold text-emerald-600 uppercase">
                        Cliente
                      </div>

                      <div className="text-xs font-black text-emerald-900">
                        {
                          loadedWebOrder.customer_name
                        }
                      </div>
                    </div>
                  </div>
                )}

                <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <div className="text-xs font-black text-blue-950">▦ Lector de códigos USB</div>
                      <p className="text-[10px] text-blue-800">Conecta un lector USB tipo teclado. El código se procesa al recibir ENTER.</p>
                    </div>
                    <label className="flex items-center gap-2 text-[10px] font-bold text-blue-900">
                      <input type="checkbox" checked={scannerTestMode} onChange={e => setScannerTestMode(e.target.checked)} />
                      Solo probar lectura
                    </label>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={scannerCode}
                      onChange={e => setScannerCode(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); processBarcodeScan(); } }}
                      placeholder="Escanea aquí o escribe el código..."
                      autoComplete="off"
                      className="min-w-0 flex-1 rounded-xl border border-blue-200 bg-white px-3.5 py-3 text-sm font-bold tracking-wide outline-none focus:border-blue-500"
                    />
                    <button type="button" onClick={processBarcodeScan} className="rounded-xl bg-blue-700 px-4 py-3 text-xs font-black text-white hover:bg-blue-600">Procesar código</button>
                  </div>
                  <p className="text-[10px] text-blue-900" aria-live="polite">{scannerFeedback}</p>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    placeholder="🔍 Buscar producto por nombre o categoría..."
                    value={
                      searchTerm
                    }
                    onChange={e =>
                      setSearchTerm(
                        e.target.value
                      )
                    }
                    className="flex-1 bg-white border border-slate-200/80 rounded-2xl px-4 py-3 text-xs focus:outline-none focus:border-blue-500 shadow-sm transition"
                  />

                  <div className="flex gap-1 overflow-x-auto pb-1 sm:pb-0">
                    {categories.map(
                      cat => (
                        <button
                          key={cat}
                          onClick={() =>
                            setSelectedCategory(
                              cat
                            )
                          }
                          className={`px-3.5 py-2.5 rounded-2xl text-xs font-bold whitespace-nowrap transition ${
                            selectedCategory ===
                            cat
                              ? 'bg-blue-600 text-white shadow-sm'
                              : 'bg-white border border-slate-200/80 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {cat}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                  {filteredProducts.map(
                    product => (
                      <div
                        key={
                          product.id
                        }
                        onClick={() =>
                          addToCart(
                            product
                          )
                        }
                        className={`bg-white border rounded-3xl p-4 flex flex-col justify-between cursor-pointer transition shadow-xs hover:shadow-md ${
                          product.stock <=
                          0
                            ? 'opacity-50 border-rose-200 bg-rose-50/20'
                            : loadedWebOrder
                            ? 'border-slate-200/80 hover:border-slate-300'
                            : 'border-slate-200/80 hover:border-blue-400 hover:-translate-y-0.5'
                        }`}
                      >
                        <div>
                          {product.image ? (
                            <div className="w-full h-24 mb-2.5 rounded-2xl overflow-hidden bg-slate-100 border border-slate-100">
                              <img
                                src={
                                  product.image
                                }
                                alt={
                                  product.name
                                }
                                className="w-full h-full object-cover"
                              />
                            </div>
                          ) : null}

                          <div className="flex justify-between items-start gap-1">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-600 bg-blue-50 px-2.5 py-0.5 rounded-lg">
                              {
                                product.category
                              }
                            </span>

                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-lg ${
                                product.stock >
                                5
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : product.stock >
                                    0
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              Stock:{' '}
                              {
                                product.stock
                              }
                            </span>
                          </div>

                          <h4 className="font-bold text-slate-800 text-xs mt-2.5 line-clamp-2">
                            {
                              product.name
                            }
                          </h4>
                        </div>

                        <div className="mt-4 pt-2 border-t border-slate-100 flex justify-between items-end">
                          <div>
                            <div className="text-sm font-black text-slate-900">
                              $
                              {product.price.toFixed(
                                2
                              )}
                            </div>

                            <div className="text-[10px] text-slate-400">
                              Bs.{' '}
                              {(
                                product.price *
                                exchangeRate
                              ).toFixed(
                                2
                              )}
                            </div>
                          </div>

                          <div className="w-8 h-8 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center font-bold text-xs shadow-2xs">
                            ＋
                          </div>
                        </div>
                      </div>
                    )
                  )}
                </div>
              </div>

              {/* CARRITO */}

              <div className="space-y-4">
                <div className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-sm space-y-4 flex flex-col h-[calc(100vh-210px)] sticky top-20">

                  <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                    <h3 className="font-extrabold text-slate-800 text-sm">
                      🛒 Carrito Actual
                    </h3>

                    <button
                      onClick={() => {
                        if (
                          loadedWebOrder
                        ) {
                          const confirmed =
                            confirm(
                              'Este pedido web se quitará del carrito local, pero seguirá aprobado en el sistema. ¿Desea continuar?'
                            );

                          if (
                            !confirmed
                          ) {
                            return;
                          }
                        }

                        setCart(
                          []
                        );

                        setLoadedWebOrder(
                          null
                        );

                        setClientName(
                          ''
                        );

                        setClientPhone(
                          ''
                        );

                        setClientDocument(
                          ''
                        );
                      }}
                      className="text-xs text-rose-500 font-bold hover:underline"
                    >
                      Vaciar
                    </button>
                  </div>

                  {loadedWebOrder ? (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3">
                      <div className="text-[10px] uppercase font-bold text-emerald-600">
                        Pedido Web
                      </div>

                      <div className="text-sm font-black text-emerald-900 mt-0.5">
                        #
                        {
                          loadedWebOrder.id
                        }
                      </div>

                      <div className="text-xs text-emerald-800 mt-1">
                        {
                          loadedWebOrder.customer_name
                        }
                      </div>

                      {loadedWebOrder.customer_phone && (
                        <div className="text-[10px] text-emerald-700 mt-1">
                          Tel:{' '}
                          {
                            loadedWebOrder.customer_phone
                          }
                        </div>
                      )}
                    </div>
                  ) : (
                    <POSCustomerSelector
                      onSelectCustomer={c => {
                        setClientName(
                          c.name
                        );

                        setClientDocument(
                          c.document
                        );

                        setClientPhone(
                          c.phone
                        );
                      }}
                    />
                  )}

                  <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                    {cart.length ===
                    0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-slate-400 text-xs text-center p-6">
                        <span className="text-3xl mb-2">
                          🛍️
                        </span>

                        El carrito está vacío. Selecciona productos para facturar.
                      </div>
                    ) : (
                      cart.map(
                        item => (
                          <div
                            key={
                              item.id
                            }
                            className="bg-slate-50/80 border border-slate-200/70 rounded-2xl p-3 flex justify-between items-center gap-2"
                          >
                            <div className="flex-1 min-w-0">
                              <div className="font-bold text-xs text-slate-800 truncate">
                                {
                                  item.name
                                }
                              </div>

                              <div className="text-[10px] text-slate-400">
                                ${item.price.toFixed(2)} {item.unitType === 'kg' ? 'por kg' : 'c/u'}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <div className="flex items-center bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                                <button
                                  onClick={() =>
                                    updateCartQuantity(
                                      item.id,
                                      -1
                                    )
                                  }
                                  className="px-2 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100"
                                >
                                  -
                                </button>

                                <span className="px-2 text-xs font-bold">
                                  {item.unitType === 'kg' ? `${item.quantity.toFixed(3)} kg` : item.quantity}
                                </span>

                                <button
                                  onClick={() =>
                                    updateCartQuantity(
                                      item.id,
                                      1
                                    )
                                  }
                                  className="px-2 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100"
                                >
                                  +
                                </button>
                              </div>

                              <button
                                onClick={() =>
                                  removeFromCart(
                                    item.id
                                  )
                                }
                                className="text-rose-500 hover:text-rose-700 text-xs font-bold p-1"
                              >
                                ×
                              </button>
                            </div>
                          </div>
                        )
                      )
                    )}
                  </div>

                  <div className="border-t border-slate-100 pt-3 space-y-2">
                    <div className="flex justify-between text-xs text-slate-500">
                      <span>
                        Subtotal
                      </span>

                      <span>
                        $
                        {subtotalUSD.toFixed(
                          2
                        )}
                      </span>
                    </div>

                    <div className="flex justify-between text-xs text-slate-500">
                      <span>
                        IVA (16%)
                      </span>

                      <span>
                        $
                        {ivaUSD.toFixed(
                          2
                        )}
                      </span>
                    </div>

                    {loadedWebOrder &&
                      loadedWebOrder.order_type ===
                        'Delivery' && (
                        <div className="flex justify-between text-xs text-slate-500">
                          <span>
                            Delivery (
                            {
                              loadedWebOrder.delivery_zone
                            })
                          </span>

                          <span>
                            $
                            {(
                              Number(
                                loadedWebOrder.totalUSD
                              ) -
                              Number(
                                loadedWebOrder.subtotalUSD
                              )
                            ).toFixed(
                              2
                            )}
                          </span>
                        </div>
                      )}

                    <div className="flex justify-between text-sm font-black text-slate-900 pt-1 border-t border-slate-100">
                      <span>
                        Total USD
                      </span>

                      <span>
                        $
                        {totalUSD.toFixed(
                          2
                        )}
                      </span>
                    </div>

                    <div className="flex justify-between text-xs font-bold text-blue-600">
                      <span>
                        Total Bs.
                      </span>

                      <span>
                        Bs.{' '}
                        {totalBs.toFixed(
                          2
                        )}
                      </span>
                    </div>

                    <button
                      disabled={
                        cart.length ===
                          0 ||
                        !isCashOpen ||
                        !activeRegisterId
                      }
                      onClick={() =>
                        setIsCheckoutModalOpen(
                          true
                        )
                      }
                      className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold py-3 rounded-2xl text-xs transition shadow-md mt-2"
                    >
                      {!isCashOpen
                        ? 'Caja Cerrada 🔒'
                        : loadedWebOrder
                        ? 'Facturar Pedido Web 💳'
                        : 'Proceder al Pago 💳'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ====================================================
            INVENTARIO
        ==================================================== */}

        {activeTab ===
          'inventory' && (
          <div className="space-y-6">
            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div>
                  <h3 className="text-sm font-black text-slate-900">🖨️ Prueba de impresora y etiquetas</h3>
                  <p className="mt-1 text-xs text-slate-500">Abre el diálogo de impresión del navegador para seleccionar tu impresora térmica. El navegador no puede detectar físicamente el dispositivo.</p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select value={printerPaperWidth} onChange={e => setPrinterPaperWidth(e.target.value as '58mm' | '80mm')} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold">
                    <option value="58mm">Papel 58 mm</option>
                    <option value="80mm">Papel 80 mm</option>
                  </select>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-[10px] font-bold text-slate-700">
                    <input type="checkbox" checked={autoPrintTicket} onChange={e => setAutoPrintTicket(e.target.checked)} />
                    Imprimir ticket al vender
                  </label>
                  <button type="button" onClick={() => window.print()} className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800">Imprimir prueba</button>
                </div>
              </div>
            </section>

            {/* ====================================================
                RESUMEN FINANCIERO DEL INVENTARIO
            ==================================================== */}
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    📊 Valoración financiera del inventario
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Incluye productos activos e inactivos con existencias mayores que cero.
                  </p>
                </div>
                <div className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-600">
                  {inventorySummary.totalProducts} productos con existencias
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* COSTO TOTAL DEL INVENTARIO */}
                <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-blue-800">
                      Costo total del inventario
                    </span>
                    <span className="text-xl">📦</span>
                  </div>
                  <p className="mt-3 text-2xl font-black text-blue-900 break-words">
                    {formatInventoryUSD(inventorySummary.totalCost)}
                  </p>
                  <p className="mt-2 text-sm font-bold text-blue-700 break-words">
                    {formatInventoryBs(inventorySummary.totalCost * inventoryRate)}
                  </p>
                  <p className="mt-2 text-[10px] text-blue-600">
                    Existencias × costo de compra
                  </p>
                </div>

                {/* VALOR TOTAL DE VENTA */}
                <div className="rounded-2xl border border-violet-200 bg-violet-50 p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-violet-800">
                      Valor total de venta
                    </span>
                    <span className="text-xl">💰</span>
                  </div>
                  <p className="mt-3 text-2xl font-black text-violet-900 break-words">
                    {formatInventoryUSD(inventorySummary.totalSale)}
                  </p>
                  <p className="mt-2 text-sm font-bold text-violet-700 break-words">
                    {formatInventoryBs(inventorySummary.totalSale * inventoryRate)}
                  </p>
                  <p className="mt-2 text-[10px] text-violet-600">
                    Existencias × precio de venta
                  </p>
                </div>

                {/* GANANCIA POTENCIAL */}
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-800">
                      Ganancia potencial
                    </span>
                    <span className="text-xl">📈</span>
                  </div>
                  <p className={`mt-3 text-2xl font-black break-words ${
                    inventoryPotentialProfit >= 0
                      ? 'text-emerald-900'
                      : 'text-red-700'
                  }`}>
                    {formatInventoryUSD(inventoryPotentialProfit)}
                  </p>
                  <p className={`mt-2 text-sm font-bold break-words ${
                    inventoryPotentialProfit >= 0
                      ? 'text-emerald-700'
                      : 'text-red-700'
                  }`}>
                    {formatInventoryBs(inventoryPotentialProfit * inventoryRate)}
                  </p>
                  <p className="mt-2 text-[10px] text-emerald-700">
                    Valor de venta − costo del inventario
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <span className="text-xs text-slate-500">
                  Existencias contabilizadas (unidades y kg)
                </span>
                <span className="text-sm font-black text-slate-800">
                  {inventorySummary.totalStock.toLocaleString('es-VE', {
                    maximumFractionDigits: 3,
                  })}
                </span>
              </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* NUEVO PRODUCTO */}

              <div className="bg-white border border-slate-200/80 rounded-3xl p-6 shadow-sm space-y-4">
                <h3 className="font-extrabold text-slate-800 text-base">
                  ➕ Nuevo Producto
                </h3>

                <form
                  onSubmit={
                    handleAddProduct
                  }
                  className="space-y-3"
                >
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Nombre *
                    </label>

                    <input
                      type="text"
                      required
                      value={newName}
                      onChange={e =>
                        setNewName(
                          e.target
                            .value
                        )
                      }
                      placeholder="Ej. Cargador Carga Rapida"
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-3.5 py-2.5 text-xs shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">Código de barras propio (opcional)</label>
                    <input
                      type="text"
                      value={newBarcode}
                      onChange={e => setNewBarcode(e.target.value)}
                      placeholder="Ej. PROD-0001 · vacío = código automático"
                      maxLength={80}
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-3.5 py-2.5 text-xs shadow-2xs"
                    />
                    <p className="mt-1 text-[10px] text-slate-400">Se imprimirá como código Code 128. Debe ser único.</p>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Descripción del Producto
                    </label>

                    <textarea
                      value={
                        newDescription
                      }
                      onChange={e =>
                        setNewDescription(
                          e.target
                            .value
                        )
                      }
                      maxLength={500}
                      rows={3}
                      placeholder="Ej. Cargador, Carga Rapida 250W."
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-3.5 py-2.5 text-xs shadow-2xs resize-none"
                    />

                    <p className="text-[10px] text-slate-400 mt-1">
                      Describe brevemente las características del producto.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold text-slate-600">
                      Imagen del Producto (ImgBB)
                    </label>

                    {newImage ? (
                      <div className="relative w-full h-32 rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 flex items-center justify-center group">
                        <img
                          src={
                            newImage
                          }
                          alt="Vista previa"
                          className="w-full h-full object-cover"
                        />

                        <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setNewImage(
                                ''
                              );
                              setSelectedFileName(
                                ''
                              );
                            }}
                            className="bg-rose-600 hover:bg-rose-500 text-white px-3 py-1.5 rounded-xl text-xs font-bold shadow"
                          >
                            Eliminar 🗑️
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="border-2 border-dashed border-slate-200 hover:border-blue-400 rounded-2xl p-4 text-center bg-slate-50/50 transition cursor-pointer relative">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={e =>
                            handleImageUploadToImgBB(
                              e,
                              false
                            )
                          }
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        />

                        <div className="space-y-1">
                          <span className="text-xl">
                            📷
                          </span>

                          <p className="text-xs font-bold text-slate-700">
                            Haz clic para subir o arrastra una imagen
                          </p>

                          <p className="text-[10px] text-slate-400">
                            PNG, JPG o WEBP
                          </p>
                        </div>
                      </div>
                    )}

                    {isUploadingImage && (
                      <div className="flex items-center gap-2 text-blue-600 text-[11px] font-bold animate-pulse pt-1">
                        <span className="inline-block animate-spin">
                          ⏳
                        </span>

                        Subiendo imagen a ImgBB...
                      </div>
                    )}

                    {selectedFileName && (
                      <p className="text-[10px] text-slate-400 truncate">
                        {
                          selectedFileName
                        }
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Costo de compra USD
                      </label>

                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={newCostPrice}
                        onChange={(e) => setNewCostPrice(e.target.value)}
                        placeholder="0.00"
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Ganancia (%)
                      </label>

                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={newProfitMargin}
                        onChange={(e) => setNewProfitMargin(e.target.value)}
                        placeholder="30"
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm"
                      />
                    </div>
                  </div>

                  <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50 p-4">
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-600">
                        Costo de compra
                      </span>

                      <strong>
                        ${parseMoney(newCostPrice).toFixed(2)}
                      </strong>
                    </div>

                    <div className="flex justify-between text-sm mt-2">
                      <span className="text-slate-600">
                        Ganancia estimada
                      </span>

                      <strong className="text-emerald-700">
                        ${(calculatedNewPrice - parseMoney(newCostPrice)).toFixed(2)}
                      </strong>
                    </div>

                    <div className="border-t border-blue-200 mt-3 pt-3 flex justify-between items-center">
                      <span className="font-bold text-slate-700">
                        Precio de venta calculado
                      </span>

                      <strong className="text-xl text-blue-700">
                        ${calculatedNewPrice.toFixed(2)}
                      </strong>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <label className="block text-[11px] font-bold text-slate-600">
                        Categoría
                      </label>

                      <button
                        type="button"
                        onClick={() =>
                          setIsAddingCategory(
                            !isAddingCategory
                          )
                        }
                        className="text-[10px] text-blue-600 font-bold hover:underline"
                      >
                        {isAddingCategory
                          ? 'Cancelar'
                          : '+ Crear Categoría'}
                      </button>
                    </div>

                    {isAddingCategory ? (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Nueva categoría..."
                          value={
                            newCategoryInput
                          }
                          onChange={e =>
                            setNewCategoryInput(
                              e.target
                                .value
                            )
                          }
                          className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs shadow-2xs"
                        />

                        <button
                          type="button"
                          onClick={
                            handleCreateCategory
                          }
                          className="bg-blue-600 text-white px-3 py-2 rounded-xl text-xs font-bold"
                        >
                          Añadir
                        </button>
                      </div>
                    ) : (
                      <select
                        value={
                          newCategory
                        }
                        onChange={e =>
                          setNewCategory(
                            e.target
                              .value
                          )
                        }
                        className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-3.5 py-2.5 text-xs font-bold text-slate-800 shadow-2xs"
                      >
                        {categoriesList.map(
                          cat => (
                            <option
                              key={cat}
                              value={cat}
                            >
                              {cat}
                            </option>
                          )
                        )}
                      </select>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Unidad de control
                    </label>
                    <select value={newUnitType} onChange={e => setNewUnitType(e.target.value as 'unit' | 'kg')} className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-3.5 py-2.5 text-xs font-bold">
                      <option value="unit">Unidad</option>
                      <option value="kg">Kilogramo (kg) — pesaje manual</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Stock Inicial * ({newUnitType === 'kg' ? 'kg' : 'unidades'})
                    </label>

                    <input
                      type="number"
                      required
                      min="0"
                      step={newUnitType === 'kg' ? '0.001' : '1'}
                      value={
                        newStock
                      }
                      onChange={e =>
                        setNewStock(
                          e.target
                            .value
                        )
                      }
                      placeholder="0"
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-3.5 py-2.5 text-xs shadow-2xs"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="checkbox"
                      id="taxableCheck"
                      checked={
                        newTaxable
                      }
                      onChange={e =>
                        setNewTaxable(
                          e.target
                            .checked
                        )
                      }
                      className="rounded text-blue-600"
                    />

                    <label
                      htmlFor="taxableCheck"
                      className="text-xs text-slate-700 font-semibold"
                    >
                      Aplica IVA (16%)
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 rounded-2xl text-xs shadow-sm mt-2 transition"
                  >
                    Guardar Producto 💾
                  </button>
                </form>
              </div>

              {/* LISTADO INVENTARIO */}

              <div className="lg:col-span-2 bg-white border border-slate-200/80 rounded-3xl p-6 shadow-sm space-y-4">
                <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                  <h3 className="font-extrabold text-slate-800 text-base">
                    📦 Listado de Inventario
                  </h3>

                  <div className="flex gap-2 flex-wrap justify-end">
                    <button
                      type="button"
                      onClick={openBulkLabels}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-violet-600 text-white hover:bg-violet-700"
                    >
                      🏷️ Imprimir etiquetas
                    </button>
                    <button
                      onClick={() =>
                        setInventoryFilterMode(
                          'all'
                        )
                      }
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${
                        inventoryFilterMode ===
                        'all'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      Todos
                    </button>

                    <button
                      onClick={() =>
                        setInventoryFilterMode(
                          'low'
                        )
                      }
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${
                        inventoryFilterMode ===
                        'low'
                          ? 'bg-amber-600 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      Stock Bajo
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 uppercase font-bold text-[10px]">
                        <th className="p-3">
                          Producto
                        </th>

                        <th className="p-3">
                          Código
                        </th>

                        <th className="p-3">
                          Categoría
                        </th>

                        <th className="p-3">
                          Descripción
                        </th>

                        <th className="p-3">
                          Precio
                        </th>

                        <th className="p-3">
                          Stock
                        </th>

                        <th className="p-3 text-right">
                          Acciones
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                      {products
                        .filter(
                          p =>
                            inventoryFilterMode ===
                              'all' ||
                            p.stock <= 5
                        )
                        .map(
                          p => (
                            <tr
                              key={
                                p.id
                              }
                              className="hover:bg-slate-50/60 transition"
                            >
                              <td className="p-3 font-bold text-slate-800 flex items-center gap-2">
                                {p.image && (
                                  <img
                                    src={
                                      p.image
                                    }
                                    alt=""
                                    className="w-8 h-8 rounded-lg object-cover"
                                  />
                                )}

                                <span>
                                  {
                                    p.name
                                  }
                                </span>

                                <span
                                  className={`ml-2 inline-flex items-center rounded-lg px-2 py-1 text-[9px] font-bold ${
                                    p.active === false
                                      ? 'bg-rose-50 text-rose-700'
                                      : 'bg-emerald-50 text-emerald-700'
                                  }`}>
                                  {p.active === false ? 'Desactivado' : 'Activo'}
                                </span>
                              </td>

                              <td className="p-3 text-slate-600 font-mono text-[10px]">
                                {p.barcode || '—'}
                              </td>

                              <td className="p-3 text-slate-500">
                                {
                                  p.category
                                }
                              </td>

                              <td
                                className="p-3 text-slate-500 max-w-xs truncate"
                                title={
                                  p.description ||
                                  ''
                                }
                              >
                                {p.description ||
                                  'Sin descripción'}
                              </td>

                              <td className="p-3 font-bold text-slate-800">
                                ${p.price.toFixed(2)}{p.unitType === 'kg' ? ' / kg' : ''}
                              </td>

                              <td
                                className={`p-3 font-bold ${
                                  p.stock <=
                                  (p.unitType === 'kg' ? 1 : 5)
                                    ? 'text-amber-600'
                                    : 'text-emerald-600'
                                }`}
                              >
                                {p.unitType === 'kg' ? `${p.stock.toFixed(3)} kg` : p.stock}
                              </td>

                              <td className="p-3 text-right">
                                <div className="flex justify-end gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    disabled={!p.barcode}
                                    onClick={() => setLabelProduct(p)}
                                    className="px-2.5 py-1.5 bg-violet-50 text-violet-700 rounded-lg font-bold hover:bg-violet-100 disabled:opacity-40"
                                  >
                                    Etiqueta
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedProductForRestock(
                                        p
                                      );

                                      setRestockAmount(
                                        ''
                                      );

                                      setIsRestockModalOpen(
                                        true
                                      );
                                    }}
                                    className="px-2.5 py-1.5 bg-emerald-50 text-emerald-700 rounded-lg font-bold hover:bg-emerald-100"
                                  >
                                    + Stock
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      openEditModal(
                                        p
                                      )
                                    }
                                    className="px-2.5 py-1.5 bg-blue-50 text-blue-700 rounded-lg font-bold hover:bg-blue-100"
                                  >
                                    Editar
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleProductActive(p)
                                    }
                                    className={`px-2.5 py-1.5 rounded-lg font-bold ${
                                      p.active === false
                                        ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                        : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                                    }`}>
                                    {p.active === false ? 'Reactivar' : 'Desactivar'}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDeleteProduct(
                                        p.id,
                                        p.name
                                      )
                                    }
                                    className="px-2.5 py-1.5 bg-rose-50 text-rose-700 rounded-lg font-bold hover:bg-rose-100"
                                  >
                                    Eliminar
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )
                        )}

                      {products.filter(
                        p =>
                          inventoryFilterMode ===
                            'all' ||
                          p.stock <= 5
                      ).length ===
                        0 && (
                        <tr>
                          <td
                            colSpan={7}
                            className="p-10 text-center text-slate-400"
                          >
                            No hay productos para mostrar.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ====================================================
            REPORTES - CENTRO DE ANALISIS GERENCIAL
        ==================================================== */}

        {activeTab === 'reports' && (
          <div className="space-y-6">
            <section className="rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 p-5 sm:p-7 text-white shadow-xl">
              <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.22em] text-cyan-300">Centro de análisis gerencial</p>
                  <h2 className="mt-2 text-2xl sm:text-3xl font-black">Conoce la salud de tu negocio</h2>
                  <p className="mt-2 max-w-2xl text-sm text-slate-300">Un resumen claro de tus ventas, rentabilidad, productos y comportamiento de pago.</p>
                </div>
                <div className="w-full lg:w-auto lg:min-w-[230px]">
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-slate-300">Período de análisis</label>
                  <select
                    value={reportFilterPeriod}
                    onChange={e => setReportFilterPeriod(e.target.value as typeof reportFilterPeriod)}
                    className="w-full rounded-xl border border-white/15 bg-slate-800 px-4 py-3 text-sm font-bold text-white outline-none focus:ring-2 focus:ring-cyan-400"
                  >
                    <option value="today">Hoy</option>
                    <option value="week">Últimos 7 días</option>
                    <option value="month">Últimos 30 días</option>
                    <option value="currentMonth">Este mes</option>
                    <option value="previousMonth">Mes anterior</option>
                    <option value="all">Todo el historial</option>
                    <option value="custom">Rango personalizado</option>
                  </select>
                </div>
              </div>
              {reportFilterPeriod === 'custom' && (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-white/5 p-4">
                  <label className="text-xs font-semibold text-slate-300">Desde
                    <input type="date" value={reportStartDate} onChange={e => setReportStartDate(e.target.value)} className="mt-1 block w-full rounded-lg border border-white/15 bg-slate-800 px-3 py-2 text-sm text-white" />
                  </label>
                  <label className="text-xs font-semibold text-slate-300">Hasta
                    <input type="date" min={reportStartDate || undefined} value={reportEndDate} onChange={e => setReportEndDate(e.target.value)} className="mt-1 block w-full rounded-lg border border-white/15 bg-slate-800 px-3 py-2 text-sm text-white" />
                  </label>
                </div>
              )}
              <div className="mt-4 text-xs text-slate-400">{reportSales.length} ventas incluidas en el análisis</div>
            </section>

            <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between"><span className="text-xs font-bold uppercase text-slate-500">Ventas totales</span><span className="rounded-xl bg-blue-50 p-2 text-blue-700">$</span></div>
                <p className="mt-3 text-2xl font-black text-slate-900">${reportTotalUSD.toFixed(2)}</p>
                <p className="mt-1 text-xs text-slate-500">Bs. {reportTotalBs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} equivalentes registrados</p>
              </div>
              <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between"><span className="text-xs font-bold uppercase text-slate-500">Ganancia bruta</span><span className="rounded-xl bg-emerald-50 p-2 text-emerald-700">↗</span></div>
                <p className="mt-3 text-2xl font-black text-emerald-700">{reportGrossProfit === null ? 'No disponible' : `$${reportGrossProfit.toFixed(2)}`}</p>
                <p className="mt-1 text-xs text-slate-500">{reportGrossProfit === null ? 'Faltan costos históricos en el detalle de ventas' : `Costo de ventas: $${(reportCostOfGoods || 0).toFixed(2)}`}</p>
              </div>
              <div className="rounded-2xl border border-violet-100 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between"><span className="text-xs font-bold uppercase text-slate-500">Transacciones</span><span className="rounded-xl bg-violet-50 p-2 text-violet-700">▤</span></div>
                <p className="mt-3 text-2xl font-black text-slate-900">{reportSales.length}</p>
                <p className="mt-1 text-xs text-slate-500">Operaciones registradas</p>
              </div>
              <div className="rounded-2xl border border-amber-100 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between"><span className="text-xs font-bold uppercase text-slate-500">Ticket promedio</span><span className="rounded-xl bg-amber-50 p-2 text-amber-700">◉</span></div>
                <p className="mt-3 text-2xl font-black text-slate-900">${reportAverageTicket.toFixed(2)}</p>
                <p className="mt-1 text-xs text-slate-500">Promedio por operación</p>
              </div>
            </section>

            <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[{ label: 'Operaciones en USD', value: reportCurrencyStats['USD'] || 0, note: 'Efectivo USD' }, { label: 'Operaciones en Bs.', value: reportCurrencyStats['Bs'] || 0, note: 'Efectivo Bs.' }, { label: 'Otros / no especificado', value: reportCurrencyStats['No especificada en el registro'] || 0, note: 'Medios sin moneda explícita' }].map(item => <div key={item.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-bold text-slate-500">{item.label}</p><p className="mt-2 text-2xl font-black text-slate-900">{item.value}</p><p className="mt-1 text-[10px] text-slate-500">{item.note}</p></div>)}
            </section>

            <section className="grid grid-cols-1 xl:grid-cols-3 gap-5">
              <div className="xl:col-span-2 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3"><div><h3 className="font-extrabold text-slate-900">Evolución de ventas</h3><p className="mt-1 text-xs text-slate-500">Ventas diarias expresadas en USD equivalente</p></div><span className="rounded-full bg-blue-50 px-3 py-1 text-[10px] font-bold text-blue-700">Tendencia</span></div>
                <div className="mt-5 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={reportDailySales} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(value: any) => [`$${Number(value).toFixed(2)}`, 'Ventas']} />
                      <Line type="monotone" dataKey="total" name="Ventas USD" stroke="#2563eb" strokeWidth={3} dot={{ r: 3 }} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                {reportSales.length === 0 && <p className="text-center text-sm text-slate-400">No hay ventas en el período seleccionado.</p>}
              </div>
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="font-extrabold text-slate-900">Métodos de pago</h3>
                <p className="mt-1 text-xs text-slate-500">Qué medios utilizan más tus clientes</p>
                <div className="mt-4 space-y-4">
                  {reportPaymentStats.map((item: any) => {
                    const share = reportSales.length ? (item.transactions / reportSales.length) * 100 : 0;
                    return <div key={item.method}>
                      <div className="mb-1 flex justify-between gap-2 text-xs"><span className="font-semibold text-slate-700">{item.method}</span><span className="font-bold text-slate-900">{item.transactions} ({share.toFixed(0)}%)</span></div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600" style={{ width: `${share}%` }} /></div>
                      <p className="mt-1 text-[10px] text-slate-500">${item.amountUSD.toFixed(2)} equivalente</p>
                    </div>;
                  })}
                  {reportPaymentStats.length === 0 && <p className="py-8 text-center text-sm text-slate-400">Sin movimientos para mostrar.</p>}
                </div>
                <p className="mt-4 rounded-xl bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-800">La distribución se basa en el método principal guardado en cada venta. Los pagos mixtos se muestran como una categoría independiente.</p>
              </div>
            </section>

            <section className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <div><h3 className="font-extrabold text-slate-900">Productos con más salidas</h3><p className="mt-1 text-xs text-slate-500">Los productos que más unidades han vendido</p></div>
                <div className="mt-4 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={reportProductsByUnits} layout="vertical" margin={{ top: 4, right: 15, left: 8, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 10 }} />
                      <YAxis type="category" dataKey="name" width={105} tick={{ fontSize: 10 }} />
                      <Tooltip formatter={(value: any) => [`${value} unidades`, 'Salidas']} />
                      <Bar dataKey="units" name="Unidades" fill="#0891b2" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                {reportProductsByUnits.length === 0 && <p className="text-center text-sm text-slate-400">No hay detalle de productos para este período.</p>}
              </div>
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <div><h3 className="font-extrabold text-slate-900">Productos más rentables</h3><p className="mt-1 text-xs text-slate-500">Ordenados por ganancia generada</p></div>
                {reportProductsByProfit.length > 0 ? <div className="mt-4 space-y-3">
                  {reportProductsByProfit.map((item: any, index: number) => <div key={item.name} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-xs font-black text-emerald-800">{index + 1}</span>
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-slate-800">{item.name}</p><p className="text-[11px] text-slate-500">{item.units} unidades vendidas</p></div>
                    <p className="text-sm font-black text-emerald-700">${item.profit.toFixed(2)}</p>
                  </div>)}
                </div> : <div className="mt-5 rounded-2xl border border-dashed border-amber-300 bg-amber-50 p-5 text-sm leading-relaxed text-amber-900">No podemos calcular el ranking de rentabilidad todavía. Las ventas deben conservar el costo del producto al momento de venderse. Así evitamos utilizar costos actuales para estimar ganancias pasadas.</div>}
                {reportHasProductDetails && !reportHasCompleteCosts && <p className="mt-3 text-[11px] text-amber-700">Este ranking incluye solamente productos cuyo detalle de venta contiene un costo registrado.</p>}
              </div>
            </section>

            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"><div><h3 className="font-extrabold text-slate-900">Resultado del negocio</h3><p className="mt-1 text-xs text-slate-500">Rentabilidad del período seleccionado</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-[10px] font-bold text-slate-600">Resumen financiero</span></div>
              <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-semibold text-slate-500">Ventas netas de IVA*</p><p className="mt-2 text-xl font-black text-slate-900">${reportSales.reduce((sum, sale) => sum + Number(sale.subtotalUSD || 0), 0).toFixed(2)}</p></div>
                <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-semibold text-slate-500">Costo de productos vendidos</p><p className="mt-2 text-xl font-black text-slate-900">{reportCostOfGoods === null ? 'No disponible' : `$${reportCostOfGoods.toFixed(2)}`}</p></div>
                <div className="rounded-2xl bg-emerald-50 p-4"><p className="text-xs font-semibold text-emerald-800">Ganancia neta estimada</p><p className="mt-2 text-xl font-black text-emerald-900">Pendiente de Finanzas</p><p className="mt-1 text-[10px] text-emerald-800">Se habilitará al integrar gastos operativos registrados.</p></div>
              </div>
              <p className="mt-3 text-[10px] leading-relaxed text-slate-500">*El subtotal corresponde al valor de los productos antes del IVA. La ganancia bruta solo se presenta cuando todos los artículos del período tienen su costo histórico disponible. La ganancia neta requiere descontar los gastos operativos clasificados en Finanzas.</p>
            </section>

            <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 p-5"><h3 className="font-extrabold text-slate-900">Historial de transacciones</h3><p className="mt-1 text-xs text-slate-500">Detalle de las ventas incluidas en este análisis</p></div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead><tr className="bg-slate-50 text-[10px] uppercase text-slate-500"><th className="p-3">ID</th><th className="p-3">Fecha</th><th className="p-3">Cliente</th><th className="p-3">Método de pago</th><th className="p-3">Total USD</th><th className="p-3">Total Bs.</th><th className="p-3">Caja</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {reportSales.map(sale => <tr key={sale.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-bold">#{sale.id}</td>
                      <td className="p-3 text-slate-500">{new Date(sale.created_at || sale.date).toLocaleString('es-VE')}</td>
                      <td className="p-3 font-semibold">{sale.clientName || 'Cliente Genérico'}</td>
                      <td className="p-3">{sale.paymentMethod}</td>
                      <td className="p-3 font-black">${Number(sale.totalUSD || 0).toFixed(2)}</td>
                      <td className="p-3">Bs. {Number(sale.totalBs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      <td className="p-3">#{sale.cashRegisterId || '—'}</td>
                    </tr>)}
                    {reportSales.length === 0 && <tr><td colSpan={7} className="p-10 text-center text-slate-400">No hay ventas para el período seleccionado.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* ====================================================
            CUENTAS / FINANZAS
        ==================================================== */}

        {activeTab ===
          'accounts' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {userPermissions.includes(
              'view_credits'
            ) && (
              <div className="bg-white border border-slate-200/80 rounded-3xl p-6 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-lg font-extrabold">💳 Cuentas por Cobrar</h3>
                    <p className="text-xs text-slate-500">Ventas a crédito, abonos y saldos pendientes.</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="bg-amber-50 text-amber-700 border border-amber-100 rounded-xl px-3 py-1 text-xs font-bold">
                      {credits.filter(c => c.balanceUSD > 0.009).length} pendientes
                    </span>
                    <button type="button" onClick={loadCredits} disabled={isLoadingCredits} className="rounded-xl border border-slate-200 px-3 py-2 text-[10px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">
                      {isLoadingCredits ? 'Actualizando…' : '↻ Actualizar'}
                    </button>
                  </div>
                </div>

                <div className="mt-4 space-y-3 max-h-[650px] overflow-y-auto">
                  {isLoadingCredits && credits.length === 0 ? (
                    <div className="text-center py-10 text-slate-400 text-xs">Cargando cuentas por cobrar…</div>
                  ) : credits.length === 0 ? (
                    <div className="text-center py-10 text-slate-400 text-xs">No hay cuentas por cobrar registradas.</div>
                  ) : (
                    credits.map(c => (
                      <div key={`${c.saleId}-${c.id}`} className="border border-slate-200 rounded-2xl p-4 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-slate-900">{c.clientName}</div>
                            <div className="text-[10px] text-slate-500 mt-1">{c.clientDocument || 'N/A'} · {c.clientPhone || 'N/A'}</div>
                            <div className="text-[10px] text-slate-400 mt-1">Venta #{c.saleId} · {c.date ? new Date(c.date).toLocaleString('es-VE') : '—'}</div>
                          </div>
                          <div className="sm:text-right">
                            <div className="text-[10px] text-slate-500">Deuda original</div>
                            <div className="font-black text-slate-900">${c.totalDebtUSD.toFixed(2)}</div>
                            <div className="text-[10px] text-slate-500">Bs. {c.totalDebtBs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-[10px]">
                          <div><div className="text-slate-500">Abonado</div><div className="mt-1 font-extrabold text-emerald-700">${c.paidUSD.toFixed(2)}</div><div className="text-slate-500">Bs. {c.paidBs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div></div>
                          <div><div className="text-slate-500">Saldo pendiente</div><div className="mt-1 font-extrabold text-amber-700">${c.balanceUSD.toFixed(2)}</div><div className="text-slate-500">Bs. {c.balanceBs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div></div>
                          <div className="text-right"><div className="text-slate-500">Estado</div><span className={`inline-block mt-1 rounded-lg px-2 py-1 font-bold ${c.status === 'Pagado' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{c.status}</span></div>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                          <div className="text-[10px] text-slate-500">{c.payments.length} abono(s) registrado(s)</div>
                          {c.balanceUSD > 0.009 ? (
                            <button type="button" onClick={() => openCreditPayment(c)} className="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-500">＋ Registrar abono</button>
                          ) : <span className="text-xs font-bold text-emerald-700">✓ Deuda cancelada</span>}
                        </div>

                        {c.payments.length > 0 && (
                          <details className="rounded-xl border border-slate-100 bg-white">
                            <summary className="cursor-pointer px-3 py-2 text-[10px] font-bold text-slate-600">Ver historial de abonos ({c.payments.length})</summary>
                            <div className="border-t border-slate-100 divide-y divide-slate-100">
                              {c.payments.map((payment, index) => (
                                <div key={payment.id || `${c.saleId}-payment-${index}`} className="flex flex-col sm:flex-row sm:justify-between gap-1 px-3 py-2 text-[10px]">
                                  <div><div className="font-bold text-slate-700">{payment.method}</div><div className="text-slate-400">{payment.createdAt ? new Date(payment.createdAt).toLocaleString('es-VE') : 'Fecha no disponible'}{payment.userName ? ` · ${payment.userName}` : ''}</div></div>
                                  <div className="sm:text-right font-bold text-slate-700">{payment.currency === 'VES' ? `Bs. ${payment.amount.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : `$${payment.amount.toFixed(2)}`}<div className="font-normal text-slate-400">Equiv. ${payment.amountUSD.toFixed(2)}</div></div>
                                </div>
                              ))}
                            </div>
                          </details>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {userPermissions.includes(
              'view_payables'
            ) ||
            userPermissions.includes(
              'manage_payables'
            ) ? (
              <div className="bg-white border border-slate-200/80 rounded-3xl p-6 shadow-sm">
                <div className="border-b border-slate-100 pb-3">
                  <h3 className="text-lg font-extrabold">
                    📑 Cuentas por Pagar
                  </h3>

                  <p className="text-xs text-slate-500">
                    Proveedores y obligaciones pendientes.
                  </p>
                </div>

                <form
                  onSubmit={
                    handleAddPayable
                  }
                  className="mt-4 bg-slate-50/70 border border-slate-200 rounded-2xl p-4 space-y-2.5"
                >
                  <input
                    value={
                      newProviderName
                    }
                    onChange={e =>
                      setNewProviderName(
                        e.target
                          .value
                      )
                    }
                    placeholder="Proveedor *"
                    required
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={
                        newProviderDoc
                      }
                      onChange={e =>
                        setNewProviderDoc(
                          e.target
                            .value
                        )
                      }
                      placeholder="RIF / Documento"
                      className="bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs"
                    />

                    <input
                      value={
                        newPayableAmountUSD
                      }
                      onChange={e =>
                        setNewPayableAmountUSD(
                          e.target
                            .value
                        )
                      }
                      placeholder="Monto USD *"
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      className="bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs"
                    />
                  </div>

                  <input
                    value={
                      newPayableDesc
                    }
                    onChange={e =>
                      setNewPayableDesc(
                        e.target
                          .value
                      )
                    }
                    placeholder="Descripción"
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs"
                  />

                  <input
                    value={
                      newDueDate
                    }
                    onChange={e =>
                      setNewDueDate(
                        e.target
                          .value
                      )
                    }
                    type="date"
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs"
                  />

                  <button className="w-full bg-blue-600 hover:bg-blue-500 text-white rounded-xl py-2.5 text-xs font-bold">
                    Registrar Cuenta
                  </button>
                </form>

                <div className="mt-4 space-y-2 max-h-[350px] overflow-y-auto">
                  {payables.map(
                    p => (
                      <div
                        key={p.id}
                        className="border border-slate-200 rounded-2xl p-4 flex justify-between gap-3"
                      >
                        <div>
                          <div className="font-bold text-sm">
                            {
                              p.providerName
                            }
                          </div>

                          <div className="text-[10px] text-slate-500">
                            {
                              p.providerDocument
                            }{' '}
                            ·{' '}
                            {
                              p.description
                            }
                          </div>

                          <div className="text-[10px] text-slate-400 mt-1">
                            Vence:{' '}
                            {
                              p.dueDate
                            }
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="font-black">
                            $
                            {p.totalDebtUSD.toFixed(
                              2
                            )}
                          </div>

                          <div className="text-[10px] text-slate-500">
                            Bs.{' '}
                            {p.totalDebtBs.toFixed(
                              2
                            )}
                          </div>

                          <span className="inline-block mt-1 bg-amber-50 text-amber-700 px-2 py-1 rounded-lg text-[9px] font-bold">
                            {
                              p.status
                            }
                          </span>
                        </div>
                      </div>
                    )
                  )}
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* ====================================================
            CLIENTES
        ==================================================== */}

        {activeTab ===
          'customers' && (
          <CustomersDirectoryModule />
        )}

        {/* ====================================================
            ROLES
        ==================================================== */}

        {activeTab === 'roles' &&
          userPermissions.includes(
            'manage_roles'
          ) && (
            <div className="bg-white border border-slate-200/80 rounded-3xl p-6 shadow-sm">
              <RolesManagerModule />
            </div>
          )}
      </main>

      {/* ======================================================
          MODAL REGISTRAR ABONO DE CRÉDITO
      ====================================================== */}
      {showCreditPaymentModal && selectedCredit && (
        <div className="fixed inset-0 z-[110] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-3xl bg-white p-5 sm:p-6 shadow-2xl my-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-black text-slate-900">＋ Registrar abono</h3>
                <p className="mt-1 text-xs text-slate-500">Venta #{selectedCredit.saleId} · {selectedCredit.clientName}</p>
              </div>
              <button type="button" onClick={() => { setShowCreditPaymentModal(false); setSelectedCredit(null); }} className="text-2xl leading-none text-slate-400 hover:text-slate-700">×</button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 p-3 text-xs">
              <div><div className="text-[10px] text-slate-500">Deuda original</div><div className="mt-1 font-black">${selectedCredit.totalDebtUSD.toFixed(2)}</div></div>
              <div><div className="text-[10px] text-slate-500">Pagado</div><div className="mt-1 font-black text-emerald-700">${selectedCredit.paidUSD.toFixed(2)}</div></div>
              <div><div className="text-[10px] text-slate-500">Saldo actual</div><div className="mt-1 font-black text-amber-700">${selectedCredit.balanceUSD.toFixed(2)}</div></div>
            </div>

            <form onSubmit={handleCreditPaymentSubmit} className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">Método de pago</label>
                <select value={creditPaymentMethod} onChange={e => { setCreditPaymentMethod(e.target.value as typeof creditPaymentMethod); setCreditPaymentAmount(''); }} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-semibold">
                  <option value="Efectivo USD">Efectivo USD</option>
                  <option value="Efectivo Bs">Efectivo Bs</option>
                  <option value="Pago Móvil">Pago Móvil (Bs)</option>
                  <option value="Zelle">Zelle (USD)</option>
                  <option value="Binance Pay">Binance Pay (USD)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">Monto del abono ({creditPaymentMethod === 'Efectivo Bs' || creditPaymentMethod === 'Pago Móvil' ? 'Bs.' : 'USD'})</label>
                <input type="number" min="0.01" step="0.01" required value={creditPaymentAmount} onChange={e => setCreditPaymentAmount(e.target.value)} placeholder="Ingrese el monto" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm" />
              </div>

              <div className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs text-blue-900 space-y-1">
                <div className="flex justify-between"><span>Tasa aplicada</span><b>Bs. {exchangeRate.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></div>
                <div className="flex justify-between"><span>Equivalente del abono</span><b>${((Number(creditPaymentAmount) || 0) / ((creditPaymentMethod === 'Efectivo Bs' || creditPaymentMethod === 'Pago Móvil') ? Math.max(exchangeRate, 1) : 1)).toFixed(2)}</b></div>
                <div className="flex justify-between border-t border-blue-200 pt-2 font-bold"><span>Saldo después del abono</span><b>${Math.max(0, selectedCredit.balanceUSD - ((Number(creditPaymentAmount) || 0) / ((creditPaymentMethod === 'Efectivo Bs' || creditPaymentMethod === 'Pago Móvil') ? Math.max(exchangeRate, 1) : 1))).toFixed(2)}</b></div>
              </div>

              <p className="text-[10px] text-slate-500">El abono se registrará en la caja abierta del usuario actual. Los pagos electrónicos se registran como ingresos electrónicos, no como efectivo físico.</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => { setShowCreditPaymentModal(false); setSelectedCredit(null); }} disabled={isSavingCreditPayment} className="flex-1 rounded-xl border border-slate-200 py-3 text-xs font-bold text-slate-600 hover:bg-slate-50">Cancelar</button>
                <button type="submit" disabled={isSavingCreditPayment || !creditPaymentAmount || Number(creditPaymentAmount) <= 0} className="flex-1 rounded-xl bg-blue-600 py-3 text-xs font-bold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50">{isSavingCreditPayment ? 'Registrando…' : 'Confirmar abono'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================
          MODAL ABRIR CAJA
      ====================================================== */}

      {showOpenCashModal && (
        <div className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6">
            <div className="flex justify-between items-center border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-black text-slate-900">
                  🔓 Abrir Caja
                </h3>

                <p className="text-[10px] text-slate-500 mt-1">
                  Usuario:{' '}
                  {currentUserObj?.name ||
                    authenticatedUser?.email ||
                    '—'}
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  setShowOpenCashModal(
                    false
                  )
                }
                className="text-slate-400 hover:text-slate-700 text-2xl"
              >
                ×
              </button>
            </div>

            <form
              onSubmit={
                handleOpenCashSubmit
              }
              className="space-y-4 pt-5"
            >
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Monto inicial USD
                </label>

                <input
                  value={
                    openingUSD
                  }
                  onChange={e =>
                    setOpeningUSD(
                      e.target
                        .value
                    )
                  }
                  type="number"
                  step="0.01"
                  min="0"
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-sm"
                  placeholder="0.00"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Monto inicial Bs.
                </label>

                <input
                  value={
                    openingBs
                  }
                  onChange={e =>
                    setOpeningBs(
                      e.target
                        .value
                    )
                  }
                  type="number"
                  step="0.01"
                  min="0"
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-sm"
                  placeholder="0.00"
                />
              </div>

              <button
                type="submit"
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 rounded-2xl"
              >
                Abrir Caja
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================
          MODAL CERRAR CAJA
      ====================================================== */}

      {showCloseCashModal && (
        <div className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6">
            <div className="flex justify-between items-center border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-black text-slate-900">
                  🔒 Arqueo / Cerrar Caja
                </h3>

                <p className="text-[10px] text-slate-500 mt-1">
                  Caja #
                  {activeRegisterId ||
                    '—'}
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  setShowCloseCashModal(
                    false
                  )
                }
                className="text-slate-400 hover:text-slate-700 text-2xl"
              >
                ×
              </button>
            </div>

            <div className="pt-5 space-y-4">
              <div className="bg-blue-50 border border-blue-100 rounded-2xl p-4 text-xs text-blue-900">
                El cierre se realizará sobre la caja abierta en la base de datos para este usuario.
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Efectivo contado USD
                </label>

                <input
                  value={
                    countedUSD
                  }
                  onChange={e =>
                    setCountedUSD(
                      e.target
                        .value
                    )
                  }
                  type="number"
                  step="0.01"
                  min="0"
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-sm"
                  placeholder="0.00"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Efectivo contado Bs.
                </label>

                <input
                  value={
                    countedBs
                  }
                  onChange={e =>
                    setCountedBs(
                      e.target
                        .value
                    )
                  }
                  type="number"
                  step="0.01"
                  min="0"
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-sm"
                  placeholder="0.00"
                />
              </div>

              <button
                type="button"
                onClick={
                  handleCloseCashSubmit
                }
                className="w-full bg-amber-600 hover:bg-amber-500 text-white font-bold py-3 rounded-2xl"
              >
                Cerrar y Arquear Caja
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================
          INFORME IMPRIMIBLE DE ARQUEO DE CAJA
      ====================================================== */}
      {showCashClosingReport && cashClosingReport && (
        <div className="fixed inset-0 z-[120] bg-slate-950/70 flex items-center justify-center p-3 overflow-y-auto">
          <style>{`
            @media print {
              body * { visibility: hidden !important; }
              #cash-closing-print, #cash-closing-print * { visibility: visible !important; }
              #cash-closing-print { position: absolute !important; inset: 0 auto auto 0 !important; width: 100% !important; max-width: none !important; margin: 0 !important; padding: 18mm !important; box-shadow: none !important; border: 0 !important; border-radius: 0 !important; }
              .cash-report-actions { display: none !important; }
              @page { size: auto; margin: 8mm; }
            }
          `}</style>
          <div className="w-full max-w-3xl max-h-[95vh] overflow-y-auto rounded-2xl bg-slate-100 p-3 sm:p-5">
            <div className="cash-report-actions flex flex-wrap justify-end gap-2 mb-3">
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-500"
              >
                🖨️ Imprimir / Guardar PDF
              </button>
              <button
                type="button"
                onClick={() => setShowCashClosingReport(false)}
                className="rounded-xl bg-slate-700 px-5 py-3 text-sm font-bold text-white hover:bg-slate-600"
              >
                Cerrar informe
              </button>
            </div>

            <div id="cash-closing-print" className="mx-auto max-w-2xl rounded-xl bg-white p-6 sm:p-9 text-slate-900 shadow-lg text-sm">
              <header className="border-b-2 border-slate-900 pb-4 text-center">
                <h1 className="text-2xl font-black tracking-wide">Post Enterprise</h1>
                <h2 className="mt-1 text-lg font-bold uppercase">Informe de arqueo de caja</h2>
                <p className="mt-2 text-xs text-slate-600">Caja #{cashClosingReport.registerId}</p>
              </header>

              <section className="grid grid-cols-2 gap-3 border-b border-slate-300 py-4 text-xs">
                <div><span className="text-slate-500">Cajero</span><p className="font-bold">{cashClosingReport.userName || cashClosingReport.userEmail || `Usuario ${cashClosingReport.userId}`}</p></div>
                <div><span className="text-slate-500">Ventas registradas</span><p className="font-bold">{cashClosingReport.salesCount}</p></div>
                <div><span className="text-slate-500">Apertura</span><p className="font-semibold">{cashClosingReport.openingDate ? new Date(cashClosingReport.openingDate).toLocaleString('es-VE') : '—'}</p></div>
                <div><span className="text-slate-500">Cierre</span><p className="font-semibold">{cashClosingReport.closingDate ? new Date(cashClosingReport.closingDate).toLocaleString('es-VE') : '—'}</p></div>
              </section>

              <section className="py-4">
                <h3 className="mb-2 font-black uppercase text-xs tracking-wide">Resumen de ventas</h3>
                <div className="space-y-2">
                  <div className="flex justify-between gap-4"><span>Ventas totales (USD equivalente)</span><b>${Number(cashClosingReport.totalSalesUSD || 0).toFixed(2)}</b></div>
                  <div className="flex justify-between gap-4"><span>Ventas totales registradas en Bs</span><b>Bs. {Number(cashClosingReport.totalSalesVES || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></div>
                  <div className="flex justify-between gap-4"><span>Efectivo USD recibido (antes de vuelto)</span><b>${Number(cashClosingReport.cashSalesUSD || 0).toFixed(2)}</b></div>
                  <div className="flex justify-between gap-4"><span>Efectivo Bs recibido</span><b>Bs. {Number(cashClosingReport.cashSalesBs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></div>
                  <div className="flex justify-between gap-4"><span>Pagos electrónicos (equiv. USD)</span><b>${Number(cashClosingReport.electronicTotalUSD || 0).toFixed(2)}</b></div>
                  <div className="flex justify-between gap-4"><span>Ventas a crédito / fiado</span><b>${Number(cashClosingReport.creditTotalUSD || 0).toFixed(2)}</b></div>
                </div>
              </section>

              <section className="border-t border-slate-300 py-4">
                <h3 className="mb-2 font-black uppercase text-xs tracking-wide">Detalle por método de pago</h3>
                <table className="w-full border-collapse text-xs">
                  <thead><tr className="border-b border-slate-400 text-left"><th className="py-2 pr-2">Método</th><th className="py-2 pr-2 text-right">Monto USD</th><th className="py-2 pr-2 text-right">Monto Bs</th><th className="py-2 text-right">Equiv. USD</th></tr></thead>
                  <tbody>
                    {(cashClosingReport.paymentBreakdown || []).map((item: any, index: number) => (
                      <tr key={`${item.method}-${index}`} className="border-b border-slate-200">
                        <td className="py-2 pr-2">{item.method}</td>
                        <td className="py-2 pr-2 text-right">${Number(item.amountUSD || 0).toFixed(2)}</td>
                        <td className="py-2 pr-2 text-right">Bs. {Number(item.amountVES || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        <td className="py-2 text-right">${Number(item.totalUSD || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                    {(!cashClosingReport.paymentBreakdown || cashClosingReport.paymentBreakdown.length === 0) && <tr><td colSpan={4} className="py-3 text-center text-slate-500">No hay ventas registradas en esta caja.</td></tr>}
                  </tbody>
                </table>
              </section>

              <section className="border-y-2 border-slate-900 py-4">
                <h3 className="mb-3 font-black uppercase text-xs tracking-wide">Conciliación de efectivo físico</h3>
                <div className="grid grid-cols-3 gap-2 text-xs font-bold"><div></div><div className="text-right">USD</div><div className="text-right">Bolívares</div></div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-xs"><span>Saldo inicial</span><span className="text-right">${Number(cashClosingReport.openingUSD || 0).toFixed(2)}</span><span className="text-right">Bs. {Number(cashClosingReport.openingBs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-xs"><span>+ Efectivo recibido</span><span className="text-right">${Number(cashClosingReport.cashSalesUSD || 0).toFixed(2)}</span><span className="text-right">Bs. {Number(cashClosingReport.cashSalesBs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-xs"><span>− Vuelto entregado en Bs</span><span className="text-right">—</span><span className="text-right">− Bs. {Number(cashClosingReport.cashOutflowBs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-300 pt-2 text-xs font-black"><span>Esperado en caja</span><span className="text-right">${Number(cashClosingReport.expectedUSD || 0).toFixed(2)}</span><span className="text-right">Bs. {Number(cashClosingReport.expectedBs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-xs"><span>Contado por cajero</span><span className="text-right">${Number(cashClosingReport.countedUSD || 0).toFixed(2)}</span><span className="text-right">Bs. {Number(cashClosingReport.countedBs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-300 pt-2 text-sm font-black"><span>Diferencia</span><span className={`text-right ${Number(cashClosingReport.differenceUSD) < -0.009 ? 'text-red-700' : Number(cashClosingReport.differenceUSD) > 0.009 ? 'text-emerald-700' : ''}`}>{Number(cashClosingReport.differenceUSD) > 0 ? '+' : ''}${Number(cashClosingReport.differenceUSD || 0).toFixed(2)}</span><span className={`text-right ${Number(cashClosingReport.differenceBs) < -0.009 ? 'text-red-700' : Number(cashClosingReport.differenceBs) > 0.009 ? 'text-emerald-700' : ''}`}>{Number(cashClosingReport.differenceBs) > 0 ? '+' : ''}Bs. {Number(cashClosingReport.differenceBs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                <p className="mt-3 text-center text-xs font-bold">{Math.abs(Number(cashClosingReport.differenceUSD || 0)) < 0.01 && Math.abs(Number(cashClosingReport.differenceBs || 0)) < 0.01 ? 'CAJA CUADRADA' : 'REVISAR DIFERENCIA DE CAJA'}</p>
              </section>

              <footer className="pt-8 text-xs text-slate-600">
                <div className="grid grid-cols-2 gap-8 text-center"><div className="border-t border-slate-500 pt-2">Firma del cajero</div><div className="border-t border-slate-500 pt-2">Revisión / supervisor</div></div>
                <p className="mt-6 text-center">Informe generado por el sistema POS Enterprise.</p>
              </footer>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================
          MODAL CHECKOUT
      ====================================================== */}

      {isCheckoutModalOpen && (
        <div className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl p-6 my-8">
            <div className="flex justify-between items-center border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-black">
                  💳{' '}
                  {loadedWebOrder
                    ? 'Facturar Pedido Web'
                    : 'Confirmar Venta'}
                </h3>

                <p className="text-[10px] text-slate-500">
                  Caja #
                  {activeRegisterId ||
                    '—'}{' '}
                  ·{' '}
                  {
                    currentUserObj?.name ||
                    'Usuario'
                  }
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  setIsCheckoutModalOpen(
                    false
                  )
                }
                className="text-slate-400 text-2xl"
              >
                ×
              </button>
            </div>

            <form
              onSubmit={
                handleCheckout
              }
              className="space-y-4 pt-5"
            >
              {loadedWebOrder ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
                  <div className="text-[10px] font-bold text-emerald-600 uppercase">
                    Pedido Web
                  </div>

                  <div className="text-lg font-black text-emerald-900">
                    #
                    {
                      loadedWebOrder.id
                    }
                  </div>

                  <div className="text-xs text-emerald-800 mt-1">
                    {
                      loadedWebOrder.customer_name
                    }
                  </div>

                  {loadedWebOrder.customer_phone && (
                    <div className="text-[10px] text-emerald-700 mt-1">
                      Tel:{' '}
                      {
                        loadedWebOrder.customer_phone
                      }
                    </div>
                  )}

                  {loadedWebOrder.order_type && (
                    <div className="text-[10px] text-emerald-700 mt-1">
                      Servicio:{' '}
                      {
                        loadedWebOrder.order_type
                      }
                      {loadedWebOrder.delivery_zone
                        ? ` · ${loadedWebOrder.delivery_zone}`
                        : ''}
                    </div>
                  )}
                </div>
              ) : (
                <POSCustomerSelector
                  onSelectCustomer={c => {
                    setClientName(
                      c.name
                    );

                    setClientDocument(
                      c.document
                    );

                    setClientPhone(
                      c.phone
                    );
                  }}
                />
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Método de pago (modo individual)
                  </label>

                  <select
                    disabled={isMixedPayment}
                    value={
                      paymentMethod
                    }
                    onChange={e =>
                      setPaymentMethod(
                        e.target
                          .value as PaymentMethodType
                      )
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-3 py-3 text-xs font-bold"
                  >
                    <option>
                      Efectivo USD
                    </option>

                    <option>
                      Efectivo Bs
                    </option>

                    <option>
                      Pago Móvil
                    </option>

                    <option>
                      Zelle
                    </option>

                    <option>
                      Binance Pay
                    </option>

                    <option value="Tarjetas de débito">
                      Tarjetas de débito (Bs.)
                    </option>

                    <option value="Tarjetas de crédito">
                      Tarjetas de crédito (Bs.)
                    </option>

                    <option>
                      Crédito / Fiado
                    </option>
                  </select>
                </div>

                {!isMixedPayment && paymentMethod ===
                  'Efectivo USD' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Efectivo recibido USD
                    </label>

                    <input
                      value={
                        cashGivenUSD
                      }
                      onChange={e =>
                        setCashGivenUSD(
                          e.target
                            .value
                        )
                      }
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-3 py-3 text-xs"
                      placeholder="0.00"
                    />
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-3">
                <label className="flex items-center gap-2 text-xs font-extrabold text-blue-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isMixedPayment}
                    onChange={e => {
                      setIsMixedPayment(e.target.checked);
                      if (e.target.checked && paymentMethod === 'Crédito / Fiado') {
                        setPaymentMethod('Efectivo USD');
                      }
                      setCashGivenUSD('');
                      setMixedCashUSD('');
                      setMixedCashBs('');
                      setMixedPagoMovilBs('');
                      setMixedZelleUSD('');
                      setMixedBinanceUSD('');
                      setMixedDebitCardBs('');
                      setMixedCreditCardBs('');
                    }}
                    className="h-4 w-4 accent-blue-600"
                  />
                  Permitir pago mixto (varios métodos)
                </label>
                <p className="mt-1 text-[10px] text-blue-800">
                  Introduzca cuánto aporta cada método. Los bolívares se convierten con la tasa vigente.
                </p>
              </div>

              {isMixedPayment ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border border-slate-200 p-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Efectivo USD aplicado</label>
                    <input type="number" min="0" step="0.01" value={mixedCashUSD} onChange={e => setMixedCashUSD(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs" placeholder="0.00" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Efectivo Bs aplicado</label>
                    <input type="number" min="0" step="0.01" value={mixedCashBs} onChange={e => setMixedCashBs(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs" placeholder="0.00" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Pago Móvil (Bs)</label>
                    <input type="number" min="0" step="0.01" value={mixedPagoMovilBs} onChange={e => setMixedPagoMovilBs(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs" placeholder="0.00" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Zelle (USD)</label>
                    <input type="number" min="0" step="0.01" value={mixedZelleUSD} onChange={e => setMixedZelleUSD(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs" placeholder="0.00" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Binance Pay (USD)</label>
                    <input type="number" min="0" step="0.01" value={mixedBinanceUSD} onChange={e => setMixedBinanceUSD(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs" placeholder="0.00" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Tarjetas de débito (Bs.)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={mixedDebitCardBs}
                      onChange={e => setMixedDebitCardBs(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs"
                      placeholder="0.00"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Tarjetas de crédito (Bs.)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={mixedCreditCardBs}
                      onChange={e => setMixedCreditCardBs(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs"
                      placeholder="0.00"
                    />
                  </div>
                  <div className="sm:col-span-2 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span>Equivalente ingresado</span>
                      <b>${(Number(mixedCashUSD || 0) + Number(mixedZelleUSD || 0) + Number(mixedBinanceUSD || 0) + (Number(mixedCashBs || 0) + Number(mixedPagoMovilBs || 0) + Number(mixedDebitCardBs || 0) + Number(mixedCreditCardBs || 0)) / Math.max(effectiveExchangeRate, 1)).toFixed(2)}</b>
                    </div>
                    <div className="flex justify-between">
                      <span>Total de la venta</span>
                      <b>${totalUSD.toFixed(2)}</b>
                    </div>
                    <p className="text-[10px] text-slate-500">La suma debe coincidir con el total antes de confirmar.</p>
                  </div>
                </div>
              ) : null}

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                {loadedWebOrder && (
                  <div className="flex justify-between text-xs text-emerald-700 font-bold">
                    <span>
                      Pedido Web
                    </span>

                    <span>
                      #
                      {
                        loadedWebOrder.id
                      }
                    </span>
                  </div>
                )}

                <div className="flex justify-between text-xs">
                  <span>
                    Subtotal
                  </span>

                  <b>
                    $
                    {subtotalUSD.toFixed(
                      2
                    )}
                  </b>
                </div>

                <div className="flex justify-between text-xs">
                  <span>
                    IVA
                  </span>

                  <b>
                    $
                    {ivaUSD.toFixed(
                      2
                    )}
                  </b>
                </div>

                {loadedWebOrder &&
                  loadedWebOrder.order_type ===
                    'Delivery' && (
                    <div className="flex justify-between text-xs">
                      <span>
                        Delivery (
                        {
                          loadedWebOrder.delivery_zone
                        })
                      </span>

                      <b>
                        $
                        {(
                          totalUSD -
                          subtotalUSD
                        ).toFixed(
                          2
                        )}
                      </b>
                    </div>
                  )}

                <div className="flex justify-between text-base font-black border-t pt-2">
                  <span>
                    Total USD
                  </span>

                  <b>
                    $
                    {totalUSD.toFixed(
                      2
                    )}
                  </b>
                </div>

                <div className="flex justify-between text-xs font-bold text-blue-600">
                  <span>
                    Total Bs.
                  </span>

                  <b>
                    Bs.{' '}
                    {totalBs.toFixed(
                      2
                    )}
                  </b>
                </div>

                {paymentMethod ===
                  'Efectivo USD' &&
                  Number(
                    cashGivenUSD ||
                      0
                  ) >=
                    totalUSD && (
                    <div className="flex justify-between text-xs text-emerald-700 font-bold border-t pt-2">
                      <span>
                        Cambio
                      </span>

                      <b>
                        $
                        {(
                          Number(
                            cashGivenUSD ||
                              0
                          ) -
                          totalUSD
                        ).toFixed(
                          2
                        )}
                      </b>
                    </div>
                  )}
              </div>

              <button
                type="submit"
                className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3.5 rounded-2xl shadow-md"
              >
                {loadedWebOrder
                  ? 'Confirmar y Facturar Pedido Web'
                  : 'Confirmar y Registrar Venta'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================
          MODAL PESAJE MANUAL
      ====================================================== */}
      {weighingProduct && (
        <div className="fixed inset-0 z-[130] bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-black text-slate-900">⚖️ Pesaje manual</h3>
              <button type="button" onClick={() => setWeighingProduct(null)} className="text-slate-400 text-2xl">×</button>
            </div>
            <p className="mt-4 text-sm font-bold text-slate-800">{weighingProduct.name}</p>
            <p className="text-xs text-slate-500 mt-1">Precio: ${weighingProduct.price.toFixed(2)} por kg · Disponible: {weighingProduct.stock.toFixed(3)} kg</p>
            <label className="block text-xs font-bold text-slate-600 mt-5 mb-2">Peso registrado en la balanza (kg)</label>
            <input autoFocus type="number" min="0.001" step="0.001" value={manualWeight} onChange={e => setManualWeight(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') confirmManualWeighing(); }} placeholder="Ej. 0.350" className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-lg font-black" />
            <div className="mt-3 rounded-xl bg-blue-50 p-3 flex justify-between text-sm"><span className="text-blue-800">Total estimado</span><b className="text-blue-900">${(Math.max(0, Number(manualWeight.replace(',', '.')) || 0) * weighingProduct.price).toFixed(2)}</b></div>
            <button type="button" onClick={confirmManualWeighing} className="w-full mt-4 rounded-2xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-500">{weighingMode === 'edit' ? 'Actualizar peso' : 'Agregar al carrito'}</button>
          </div>
        </div>
      )}

      {/* ======================================================
          MODAL REPOSICIÓN
      ====================================================== */}

      {isRestockModalOpen &&
        selectedProductForRestock && (
          <div className="fixed inset-0 z-[100] bg-slate-950/60 flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6">
              <div className="flex justify-between items-center border-b border-slate-100 pb-4">
                <h3 className="font-black">
                  📦 Reabastecer Producto
                </h3>

                <button
                  type="button"
                  onClick={() =>
                    setIsRestockModalOpen(
                      false
                    )
                  }
                  className="text-slate-400 text-2xl"
                >
                  ×
                </button>
              </div>

              <form
                onSubmit={
                  handleRestock
                }
                className="pt-5 space-y-4"
              >
                <div className="bg-slate-50 rounded-2xl p-4">
                  <div className="font-bold text-sm">
                    {
                      selectedProductForRestock.name
                    }
                  </div>

                  <div className="text-xs text-slate-500 mt-1">
                    Stock actual: {selectedProductForRestock.stock.toFixed(selectedProductForRestock.unitType === 'kg' ? 3 : 0)} {selectedProductForRestock.unitType === 'kg' ? 'kg' : 'unidades'}
                  </div>
                </div>

                <input
                  autoFocus
                  required
                  type="number"
                  min={
                    selectedProductForRestock.unitType === 'kg'
                      ? '0.001'
                      : '1'
                  }
                  step={
                    selectedProductForRestock.unitType === 'kg'
                      ? '0.001'
                      : '1'
                  }
                  value={restockAmount}
                  onChange={e =>
                    setRestockAmount(e.target.value)
                  }
                  placeholder={
                    selectedProductForRestock.unitType === 'kg'
                      ? 'Cantidad en kg (ej. 0.250)'
                      : 'Cantidad de unidades'
                  }
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-sm"
                />

                <button
                  type="submit"
                  className="w-full bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl py-3 font-bold"
                >
                  Reabastecer
                </button>
              </form>
            </div>
          </div>
        )}

      {/* ======================================================
          MODAL EDITAR PRODUCTO
      ====================================================== */}

      {isEditModalOpen &&
        editingProduct && (
          <div className="fixed inset-0 z-[100] bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl p-6 my-6">
              <div className="flex justify-between items-center border-b border-slate-100 pb-4">
                <h3 className="font-black">
                  ✏️ Editar Producto
                </h3>

                <button
                  type="button"
                  onClick={() =>
                    setIsEditModalOpen(
                      false
                    )
                  }
                  className="text-slate-400 text-2xl"
                >
                  ×
                </button>
              </div>

              <form
                onSubmit={
                  handleUpdateProduct
                }
                className="pt-5 space-y-3"
              >
                <input
                  required
                  value={
                    editName
                  }
                  onChange={e =>
                    setEditName(
                      e.target
                        .value
                    )
                  }
                  placeholder="Nombre"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs"
                />

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Código de barras propio</label>
                  <input
                    type="text"
                    value={editBarcode}
                    onChange={e => setEditBarcode(e.target.value)}
                    maxLength={80}
                    placeholder="Escribe el nuevo código; deja vacío para conservarlo"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Costo de compra USD
                    </label>

                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={editCostPrice}
                      onChange={(e) => setEditCostPrice(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Ganancia (%)
                    </label>

                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={editProfitMargin}
                      onChange={(e) => setEditProfitMargin(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm"
                    />
                  </div>
                </div>

                <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50 p-4">
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-600">
                      Costo de compra
                    </span>

                    <strong>
                      ${parseMoney(editCostPrice).toFixed(2)}
                    </strong>
                  </div>

                  <div className="flex justify-between text-sm mt-2">
                    <span className="text-slate-600">
                      Ganancia estimada
                    </span>

                    <strong className="text-emerald-700">
                      ${(calculatedEditPrice - parseMoney(editCostPrice)).toFixed(2)}
                    </strong>
                  </div>

                  <div className="border-t border-blue-200 mt-3 pt-3 flex justify-between items-center">
                    <span className="font-bold text-slate-700">
                      Precio de venta calculado
                    </span>

                    <strong className="text-xl text-blue-700">
                      ${calculatedEditPrice.toFixed(2)}
                    </strong>
                  </div>
                </div>

                <select value={editUnitType} onChange={e => setEditUnitType(e.target.value as 'unit' | 'kg')} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold">
                  <option value="unit">Unidad</option>
                  <option value="kg">Kilogramo (kg) — pesaje manual</option>
                </select>

                <input
                  required
                  type="number"
                  min="0"
                  step={editUnitType === 'kg' ? '0.001' : '1'}
                  value={
                    editStock
                  }
                  onChange={e =>
                    setEditStock(
                      e.target
                        .value
                    )
                  }
                  placeholder="Stock"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs"
                />

                <select
                  value={
                    editCategory
                  }
                  onChange={e =>
                    setEditCategory(
                      e.target
                        .value
                    )
                  }
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold"
                >
                  {categoriesList.map(
                    cat => (
                      <option
                        key={cat}
                        value={cat}
                      >
                        {cat}
                      </option>
                    )
                  )}
                </select>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="editTaxableCheck"
                    checked={editTaxable}
                    onChange={e =>
                      setEditTaxable(e.target.checked)
                    }
                    className="rounded text-blue-600"
                  />

                  <label
                    htmlFor="editTaxableCheck"
                    className="text-xs text-slate-700 font-semibold"
                  >
                    Aplica IVA (16%)
                  </label>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Descripción del plato
                  </label>

                  <textarea
                    value={
                      editDescription
                    }
                    onChange={e =>
                      setEditDescription(
                        e.target
                          .value
                      )
                    }
                    maxLength={500}
                    rows={3}
                    placeholder="Describe brevemente el plato..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs resize-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Imagen
                  </label>

                  {editImage ? (
                    <img
                      src={
                        editImage
                      }
                      alt="Vista previa"
                      className="w-full h-32 object-cover rounded-2xl border"
                    />
                  ) : null}

                  <input
                    type="file"
                    accept="image/*"
                    onChange={e =>
                      handleImageUploadToImgBB(
                        e,
                        true
                      )
                    }
                    className="w-full mt-2 text-xs"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full bg-blue-600 hover:bg-blue-500 text-white rounded-2xl py-3 font-bold"
                >
                  Guardar Cambios
                </button>
              </form>
            </div>
          </div>
        )}

      {/* ======================================================
          MODAL VENTA EXITOSA / TICKET
      ====================================================== */}

      <style>{`@media print { body * { visibility: hidden !important; } #device-printer-test, #device-printer-test * { visibility: visible !important; } #device-printer-test { display: block !important; position: absolute !important; left: 0 !important; top: 0 !important; } #barcode-label-print { display: none !important; } @page { size: auto; margin: 2mm; } }`}</style>
      <div id="device-printer-test" className="hidden">
        <div className="mx-auto p-3 text-center text-black" style={{ width: printerPaperWidth, fontFamily: 'Arial, sans-serif' }}>
          <div className="text-lg font-black">POS ENTERPRISE</div>
          <div className="my-2 border-b border-dashed border-black" />
          <div className="text-sm font-bold">PRUEBA DE IMPRESIÓN</div>
          <div className="mt-2 text-xs">Si puedes leer este texto, el diálogo de impresión está funcionando.</div>
          <div className="my-2 border-b border-dashed border-black" />
          <div className="text-xs">Prueba de caracteres: 1234567890</div>
          <div className="text-xs">Fecha: {new Date().toLocaleString('es-VE')}</div>
          <div className="mt-3 text-xs font-bold">58 / 80 mm · POS Enterprise</div>
        </div>
      </div>

      {isBulkLabelModalOpen && (
        <div className="fixed inset-0 z-[160] bg-slate-950/70 flex items-center justify-center p-3 overflow-y-auto">
          <div className="w-full max-w-5xl max-h-[94vh] overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-black text-slate-900">🏷️ Impresión de etiquetas de precios</h3>
                <p className="text-xs text-slate-500 mt-1">Selecciona uno, varios o todos los productos y define cuántas etiquetas necesitas.</p>
              </div>
              <button type="button" onClick={() => setIsBulkLabelModalOpen(false)} className="self-end text-2xl text-slate-400">×</button>
            </div>

            <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50 p-4">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <div className="text-sm font-black text-slate-900">Conexión de impresión directa (QZ Tray)</div>
                  <p className="mt-1 text-xs text-slate-600">Detecta las impresoras instaladas en esta computadora. La impresión habitual de tickets no se modifica.</p>
                </div>
                <button type="button" disabled={qzBusy} onClick={handleFindQzPrinters} className="rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">
                  {qzBusy ? 'Conectando...' : 'Detectar impresoras'}
                </button>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-[1fr_auto]">
                <select value={qzSelectedPrinter} onChange={e => handleQzPrinterChange(e.target.value)} disabled={qzPrinters.length === 0 || qzBusy} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-800">
                  <option value="">Selecciona una impresora detectada</option>
                  {qzPrinters.map(printer => <option key={printer} value={printer}>{printer}</option>)}
                </select>
                <button type="button" disabled={!qzSelectedPrinter || qzBusy} onClick={handleQzTestPrint} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40">
                  {qzBusy ? 'Enviando...' : 'Probar impresión directa'}
                </button>
              </div>
              <p className="mt-2 text-[11px] text-slate-600" aria-live="polite">Estado: {qzStatus}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
              <label className="text-xs font-bold text-slate-600">Moneda de impresión
                <select value={bulkLabelCurrency} onChange={e => setBulkLabelCurrency(e.target.value as 'USD' | 'VES' | 'BOTH')} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm">
                  <option value="USD">Solo dólares ($)</option>
                  <option value="VES">Solo bolívares (Bs.)</option>
                  <option value="BOTH">Dólares y bolívares</option>
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600 md:col-span-2">Buscar producto
                <input value={bulkLabelSearch} onChange={e => setBulkLabelSearch(e.target.value)} placeholder="Nombre, código o categoría..." className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 mt-4 rounded-xl bg-slate-50 p-3">
              <div className="text-xs text-slate-600"><b>{selectedBulkLabelProducts.length}</b> productos · <b>{bulkLabelCopies}</b> etiquetas</div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setBulkLabelSelection(Object.fromEntries(products.filter(p => p.active !== false).map(p => [p.id, 1])))} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white">Seleccionar todos</button>
                <button type="button" onClick={() => setBulkLabelSelection({})} className="rounded-lg bg-white border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600">Limpiar</button>
              </div>
            </div>

            <div className="mt-3 max-h-[42vh] overflow-y-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-100 text-slate-600"><tr><th className="p-3">Seleccionar</th><th className="p-3">Producto</th><th className="p-3">Código</th><th className="p-3">Precio USD</th><th className="p-3">Cantidad</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {products.filter(p => p.active !== false && `${p.name} ${p.barcode || ''} ${p.category || ''}`.toLowerCase().includes(bulkLabelSearch.toLowerCase())).map(product => {
                    const quantity = Number(bulkLabelSelection[product.id] || 0);
                    return <tr key={product.id} className="hover:bg-slate-50">
                      <td className="p-3"><input aria-label={`Seleccionar ${product.name}`} type="checkbox" checked={quantity > 0} onChange={e => setBulkLabelSelection(current => { const next = {...current}; if (e.target.checked) next[product.id] = 1; else delete next[product.id]; return next; })} className="h-4 w-4" /></td>
                      <td className="p-3 font-bold text-slate-800">{product.name}{product.unitType === 'kg' ? ' / kg' : ''}</td>
                      <td className="p-3 font-mono text-slate-500">{product.barcode || 'Sin código'}</td>
                      <td className="p-3 font-bold">${Number(product.price || 0).toFixed(2)}</td>
                      <td className="p-3"><input type="number" min="1" max="500" disabled={quantity === 0} value={quantity || ''} onChange={e => setBulkLabelSelection(current => ({...current, [product.id]: Math.max(1, Math.min(500, Number(e.target.value) || 1))}))} className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 disabled:bg-slate-100" /></td>
                    </tr>;
                  })}
                  {products.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-slate-400">No hay productos cargados.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-[11px] text-slate-500">Los bolívares se calculan con la tasa BCV configurada: Bs. {Number(exchangeRate || 0).toLocaleString('es-VE', {minimumFractionDigits: 2, maximumFractionDigits: 2})} por dólar. Los productos sin código también pueden imprimirse.</p>
              <div className="flex gap-2 shrink-0">
                <button type="button" onClick={() => setIsBulkLabelModalOpen(false)} className="rounded-xl bg-slate-100 px-4 py-3 text-xs font-bold text-slate-700">Cancelar</button>
                <button type="button" disabled={bulkLabelCopies === 0 || !Number.isFinite(exchangeRate) || exchangeRate <= 0} onClick={printBulkLabels} className="rounded-xl bg-violet-600 px-5 py-3 text-xs font-bold text-white disabled:opacity-40">🖨️ Imprimir {bulkLabelCopies} etiquetas</button>
              </div>
            </div>
          </div>

          <div ref={bulkLabelPrintRef} id="bulk-price-label-print" className="hidden">
            {selectedBulkLabelProducts.flatMap(product => Array.from({length: Number(bulkLabelSelection[product.id] || 0)}, (_, copyIndex) => (
              <div key={`${product.id}-${copyIndex}`} className="price-label-print">
                <div className="price-label-name">{product.name}</div>
                {bulkLabelCurrency !== 'VES' && <div className="price-label-usd">${Number(product.price || 0).toFixed(2)}{product.unitType === 'kg' ? ' / kg' : ''}</div>}
                {bulkLabelCurrency !== 'USD' && <div className="price-label-ves">Bs. {(Number(product.price || 0) * Number(exchangeRate || 0)).toLocaleString('es-VE', {minimumFractionDigits: 2, maximumFractionDigits: 2})}{product.unitType === 'kg' ? ' / kg' : ''}</div>}
                {product.barcode && <><svg data-label-barcode={product.barcode} className="price-label-barcode" /><div className="price-label-code">{product.barcode}</div></>}
                <div className="price-label-brand">POS ENTERPRISE</div>
              </div>
            )))}
          </div>
          <style>{`@media print {
            @page { size: 58mm 32mm; margin: 0; }
            html, body { width: 58mm !important; margin: 0 !important; padding: 0 !important; }
            body * { visibility: hidden !important; }
            #bulk-price-label-print, #bulk-price-label-print * { visibility: visible !important; }
            #bulk-price-label-print {
              display: block !important;
              position: fixed !important;
              inset: 0 auto auto 0 !important;
              width: 58mm !important;
              min-width: 58mm !important;
              margin: 0 !important;
              padding: 0 !important;
              background: #fff !important;
              z-index: 2147483647 !important;
            }
            #bulk-price-label-print .price-label-print {
              box-sizing: border-box !important;
              width: 58mm !important;
              min-width: 58mm !important;
              height: 32mm !important;
              min-height: 32mm !important;
              max-height: 32mm !important;
              margin: 0 !important;
              padding: 2mm 3mm !important;
              overflow: hidden !important;
              display: flex !important;
              flex: none !important;
              flex-direction: column !important;
              align-items: center !important;
              justify-content: center !important;
              position: relative !important;
              page-break-inside: avoid !important;
              break-inside: avoid !important;
              page-break-after: auto !important;
              break-after: auto !important;
              background: #fff !important;
              color: #000 !important;
              font-family: Arial, sans-serif !important;
              text-align: center !important;
            }
            #bulk-price-label-print .price-label-print:not(:last-child) {
              page-break-after: always !important;
              break-after: page !important;
            }
            .price-label-name { display: block !important; width: 100% !important; font-size: 11pt !important; line-height: 1.05 !important; font-weight: 900 !important; max-height: 6mm !important; overflow: hidden !important; overflow-wrap: anywhere !important; text-transform: uppercase !important; }
            .price-label-usd { font-size: 21pt !important; line-height: 1 !important; font-weight: 900 !important; white-space: nowrap !important; }
            .price-label-ves { font-size: 16pt !important; line-height: 1 !important; font-weight: 900 !important; white-space: nowrap !important; }
            .price-label-barcode { display: block !important; width: 44mm !important; max-width: 44mm !important; height: 7mm !important; max-height: 7mm !important; }
            .price-label-code { font-size: 6pt !important; line-height: 1 !important; letter-spacing: 0.5px !important; }
            .price-label-brand { font-size: 5pt !important; line-height: 1 !important; font-weight: 700 !important; margin-top: 0.5mm !important; }
            #device-printer-test, #barcode-label-print { display: none !important; visibility: hidden !important; }
          }`}</style>
        </div>
      )}

      {labelProduct && (
        <div className="fixed inset-0 z-[150] bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
          <style>{`@media print { body * { visibility: hidden !important; } #barcode-label-print, #barcode-label-print * { visibility: visible !important; } #barcode-label-print { display: block !important; position: absolute !important; left: 0 !important; top: 0 !important; width: 50mm !important; min-height: 30mm !important; padding: 3mm !important; background: white !important; color: black !important; } #device-printer-test { display: none !important; } @page { size: 50mm 30mm; margin: 0; } }`}</style>
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-black text-slate-900">Etiqueta de producto</h3>
              <button type="button" onClick={() => setLabelProduct(null)} className="text-2xl text-slate-400">×</button>
            </div>
            <div className="my-5 rounded-xl border border-dashed border-slate-300 p-4 text-center">
              <div className="text-sm font-black text-slate-900">{labelProduct.name}</div>
              <div className="mt-1 text-xs text-slate-600">${labelProduct.price.toFixed(2)}{labelProduct.unitType === 'kg' ? ' / kg' : ''}</div>
              <svg ref={labelBarcodeRef} className="mx-auto mt-2 max-w-full" />
              <div className="mt-1 text-[10px] text-slate-500">Código propio · Code 128</div>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setLabelProduct(null)} className="flex-1 rounded-xl bg-slate-100 py-3 text-xs font-bold text-slate-700">Cancelar</button>
              <button type="button" onClick={() => window.print()} className="flex-1 rounded-xl bg-blue-600 py-3 text-xs font-bold text-white">Imprimir etiqueta</button>
            </div>
          </div>
          <div id="barcode-label-print" className="hidden bg-white p-2 text-center text-black">
            <div className="text-[10px] font-black">{labelProduct.name}</div>
            <div className="text-[9px]">${labelProduct.price.toFixed(2)}{labelProduct.unitType === 'kg' ? ' / kg' : ''}</div>
            <svg ref={labelPrintBarcodeRef} className="mx-auto max-w-full" />
            <div className="text-[8px] font-mono">{labelProduct.barcode}</div>
          </div>
        </div>
      )}

      {successModalData?.isOpen && (
        <div className="fixed inset-0 z-[110] bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
<style>{`
  .print-ticket {
    display: none;
  }

  @media print {
    @page {
      size: ${printerPaperWidth} auto;
      margin: 0;
    }

    html,
    body {
      margin: 0 !important;
      padding: 0 !important;
      width: ${printerPaperWidth} !important;
      min-width: 0 !important;
      background: #fff !important;
    }

    body * {
      visibility: hidden !important;
    }

    .print-ticket,
    .print-ticket * {
      visibility: visible !important;
    }

    .print-ticket {
      display: block !important;
      position: absolute !important;
      top: 0 !important;
      left: ${printerPaperWidth === '58mm' ? '-0.7mm' : '0'} !important;
      width: ${printerPaperWidth === '58mm' ? '47.5mm' : '72mm'} !important;
      max-width: ${printerPaperWidth === '58mm' ? '47.5mm' : '72mm'} !important;
      min-width: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: hidden !important;
      background: #fff !important;
      color: #000 !important;
      box-shadow: none !important;
    }

    .ticket-actions,
    #device-printer-test,
    #barcode-label-print {
      display: none !important;
      visibility: hidden !important;
    }

    .thermal-receipt {
      display: block !important;
      box-sizing: border-box !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      margin: 0 !important;
      padding: 1mm 1.5mm 1mm 0.5mm !important;
      overflow: hidden !important;
      background: #fff !important;
      color: #000 !important;
      font-family: Arial, Helvetica, sans-serif !important;
      font-size: ${printerPaperWidth === '58mm' ? '7pt' : '7.5pt'} !important;
      line-height: 1.2 !important;
      font-weight: 400 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    .thermal-receipt p,
    .thermal-receipt span,
    .thermal-receipt div {
      -webkit-font-smoothing: none !important;
      text-rendering: geometricPrecision !important;
    }

    .thermal-receipt,
    .thermal-receipt * {
      box-sizing: border-box !important;
      max-width: 100% !important;
    }

    .thermal-receipt .tr-center {
      text-align: center !important;
    }

    .thermal-receipt .tr-left {
      text-align: left !important;
    }

    .thermal-receipt .tr-store {
      font-weight: 900 !important;
      font-size: 1.12em !important;
      line-height: 1.15 !important;
      margin: 1mm 0 !important;
      overflow-wrap: anywhere !important;
      white-space: normal !important;
    }

    .thermal-receipt .tr-bold {
      font-weight: 900 !important;
    }

    .thermal-receipt .tr-row {
      display: flex !important;
      justify-content: space-between !important;
      align-items: flex-start !important;
      gap: 2mm !important;
      width: 100% !important;
      min-width: 0 !important;
      margin: 0.7mm 0 !important;
      overflow-wrap: anywhere !important;
    }

    .thermal-receipt .tr-row > span:first-child {
      flex: 1 1 auto !important;
      min-width: 0 !important;
      overflow-wrap: anywhere !important;
    }

    .thermal-receipt .tr-row > span:last-child {
      flex: 0 0 auto !important;
      white-space: nowrap !important;
      text-align: right !important;
    }

    .thermal-receipt .tr-total-row {
      display: flex !important;
      justify-content: space-between !important;
      align-items: baseline !important;
      gap: 2mm !important;
      width: 100% !important;
      min-width: 0 !important;
      margin: 1mm 0 !important;
      font-weight: 900 !important;
      font-size: 1.05em !important;
    }

    .thermal-receipt .tr-total-row > span:last-child {
      flex: 0 0 auto !important;
      white-space: nowrap !important;
      text-align: right !important;
    }

    .thermal-receipt .tr-item {
      margin: 1.2mm 0 !important;
      width: 100% !important;
      min-width: 0 !important;
      overflow-wrap: anywhere !important;
    }

    .thermal-receipt .tr-item-title {
      display: block !important;
      width: 100% !important;
      font-weight: 900 !important;
      overflow-wrap: anywhere !important;
      white-space: normal !important;
    }

    .thermal-receipt .tr-item-meta {
      display: flex !important;
      justify-content: space-between !important;
      align-items: baseline !important;
      gap: 2mm !important;
      width: 100% !important;
      min-width: 0 !important;
      margin-top: 0.4mm !important;
    }

    .thermal-receipt .tr-item-meta > span:first-child {
      flex: 1 1 auto !important;
      min-width: 0 !important;
      overflow-wrap: anywhere !important;
    }

    .thermal-receipt .tr-item-meta > span:last-child {
      flex: 0 0 auto !important;
      white-space: nowrap !important;
      font-weight: 900 !important;
      text-align: right !important;
    }

    .thermal-receipt .tr-sep {
      border-top: 1px dashed #000 !important;
      margin: 1.5mm 0 !important;
      width: 100% !important;
    }

    .thermal-receipt .tr-thanks {
      text-align: center !important;
      font-weight: 900 !important;
      margin-top: 1.5mm !important;
    }

    .thermal-receipt .tr-legal {
      text-align: center !important;
      font-size: 0.88em !important;
      margin-top: 0.7mm !important;
    }
  }
`}</style>
          <div className="bg-white w-full max-w-md rounded-3xl p-6 text-center shadow-2xl">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center text-3xl mx-auto">
              ✅
            </div>

            <h3 className="text-xl font-black mt-4">
              ¡Venta Registrada!
            </h3>

            {successModalData.changeUSD >
              0 && (
              <div className="mt-4 bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
                <div className="text-xs text-emerald-700 font-bold">
                  Cambio a entregar
                </div>

                <div className="text-2xl font-black text-emerald-900">
                  $
                  {successModalData.changeUSD.toFixed(
                    2
                  )}
                </div>

                <div className="text-xs text-emerald-700">
                  Bs.{' '}
                  {successModalData.changeBs.toFixed(
                    2
                  )}
                </div>
              </div>
            )}

            <div className="ticket-actions mt-5 flex gap-2">
              <button
                type="button"
                onClick={() =>
                  window.print()
                }
                className="flex-1 bg-slate-900 text-white py-3 rounded-2xl text-xs font-bold"
              >
                🖨️ Imprimir Ticket
              </button>

              <button
                type="button"
                onClick={() =>
                  setSuccessModalData(
                    null
                  )
                }
                className="flex-1 bg-blue-600 text-white py-3 rounded-2xl text-xs font-bold"
              >
                Cerrar
              </button>
            </div>

            {lastPrintedSale && (
              <div className="print-ticket mt-5 border-t pt-4">
                <ThermalReceipt
                  sale={lastPrintedSale}
                  paperWidth={printerPaperWidth}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
