'use client';

import { useState, useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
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
    useState<string[]>([
     
    ]);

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
  const bulkLabelPrintRef = useRef<HTMLDivElement | null>(null);
  const labelBarcodeRef = useRef<SVGSVGElement | null>(null);
  const labelPrintBarcodeRef = useRef<SVGSVGElement | null>(null);
  const [printerPaperWidth, setPrinterPaperWidth] = useState<'58mm' | '80mm'>('80mm');
  const [autoPrintTicket, setAutoPrintTicket] = useState(false);
  const [scannerCode, setScannerCode] = useState('');
  const [scannerFeedback, setScannerFeedback] = useState('Lector listo. Escanea un código y presiona ENTER.');
  const [scannerTestMode, setScannerTestMode] = useState(false);

  // 1. Agregar el estado de edición editTaxable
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
    setIsBulkLabelModalOpen(true);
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
    const labels = printRoot.querySelectorAll('.price-label-print');
    if (labels.length !== bulkLabelCopies) {
      console.error('La cantidad de etiquetas preparadas no coincide con la seleccionada.', {
        expected: bulkLabelCopies,
        actual: labels.length
      });
      return;
    }
    window.setTimeout(() => window.print(), 250);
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
          ); if (product) {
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

    const totalOrder
