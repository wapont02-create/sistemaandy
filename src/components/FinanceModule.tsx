'use client'; 

import { useEffect, useMemo, useState } from 'react';
import { downloadExcelCsv } from '@/lib/exportExcel';
import AppModal from '@/components/AppModal';

type FinanceProduct = {
  id: number;
  name: string;
  barcode?: string;'use client'; 

import { useEffect, useMemo, useState } from 'react';
import { downloadExcelCsv } from '@/lib/exportExcel';
import AppModal from '@/components/AppModal';

type FinanceProduct = {
  id: number;
  name: string;
  barcode?: string;
  stock: number;
  costPrice: number;
  unitType?: 'unit' | 'kg';
  active?: boolean;
};

type PurchaseLine = {
  productId: string;
  search: string;
  quantity: string;
  unitCostUSD: string;
};

type FinanceItem = {
  id: number;
  productId: number | null;
  productName: string;
  barcode: string;
  quantity: number;
  unitCostUSD: number;
  subtotalUSD: number;
};

type FinanceTransaction = {
  id: number;
  type: 'fixed_expense' | 'operational_expense' | 'inventory_purchase';
  category: string;
  description: string;
  supplier: string;
  supplierDocument: string;
  amountUSD: number;
  exchangeRate: number;
  amountVES: number;
  date: string;
  paymentStatus: 'Pagado' | 'Pendiente';
  dueDate: string;
  isRecurring: boolean;
  recurrence: string;
  inventoryUpdated: boolean;
  notes: string;
  items: FinanceItem[];
};

type SaleIncome = { id: number; amountUSD: number; amountVES: number; date: string };

const todayLocal = () => {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
};

const money = (value: number) => `$${(Number(value) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const typeLabel = (type: FinanceTransaction['type']) => {
  if (type === 'fixed_expense') return 'Gasto fijo';
  if (type === 'inventory_purchase') return 'Compra de inventario';
  return 'Gasto operativo';
};

export default function FinanceModule({
  products,
  exchangeRate,
  onProductsUpdated,
}: {
  products: FinanceProduct[];
  exchangeRate: number;
  onProductsUpdated: () => void;
}) {
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [sales, setSales] = useState<SaleIncome[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);

  const [type, setType] = useState<FinanceTransaction['type']>('fixed_expense');
  const [category, setCategory] = useState('Servicios');
  const [description, setDescription] = useState('');
  const [supplier, setSupplier] = useState('');
  const [supplierDocument, setSupplierDocument] = useState('');
  const [amountUSD, setAmountUSD] = useState('');
  const [date, setDate] = useState(todayLocal());
  const [rate, setRate] = useState(String(exchangeRate || ''));
  const [paymentStatus, setPaymentStatus] = useState<'Pagado' | 'Pendiente'>('Pagado');
  const [dueDate, setDueDate] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrence, setRecurrence] = useState('Mensual');
  const [notes, setNotes] = useState('');
  const [inventoryUpdated, setInventoryUpdated] = useState(true);
  const [purchaseLines, setPurchaseLines] = useState<PurchaseLine[]>([
    { productId: '', search: '', quantity: '1', unitCostUSD: '' },
  ]);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [transactionSearch, setTransactionSearch] = useState('');

  const loadFinance = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/finance', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data?.success) {
        throw new Error(data?.error || 'No se pudieron cargar los movimientos financieros.');
      }
      setTransactions(Array.isArray(data.transactions) ? data.transactions : []);
      setSales(Array.isArray(data.sales) ? data.sales : []);
    } catch (err: any) {
      setError(err?.message || 'Error consultando Finanzas.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setRate(String(exchangeRate || ''));
  }, [exchangeRate]);

  useEffect(() => {
    loadFinance();
  }, []);

  const filteredTransactions = useMemo(() => transactions.filter(item => {
    if (fromDate && item.date < fromDate) return false;
    if (toDate && item.date > toDate) return false;
    if (filterType !== 'all' && item.type !== filterType) return false;
    const query = transactionSearch.trim().toLocaleLowerCase();
    if (query) {
      const searchable = [
        item.description, item.category, item.supplier, item.supplierDocument,
        ...item.items.flatMap(line => [line.productName, line.barcode]),
      ].join(' ').toLocaleLowerCase();
      if (!searchable.includes(query)) return false;
    }
    return true;
  }), [transactions, fromDate, toDate, filterType, transactionSearch]);

  const filteredSales = useMemo(() => sales.filter(item => {
    const saleDate = String(item.date || '').slice(0, 10);
    if (fromDate && saleDate < fromDate) return false;
    if (toDate && saleDate > toDate) return false;
    return true;
  }), [sales, fromDate, toDate]);

  const totals = useMemo(() => {
    const fixed = filteredTransactions.filter(x => x.type === 'fixed_expense').reduce((sum, x) => sum + x.amountUSD, 0);
    const operational = filteredTransactions.filter(x => x.type === 'operational_expense').reduce((sum, x) => sum + x.amountUSD, 0);
    const purchases = filteredTransactions.filter(x => x.type === 'inventory_purchase').reduce((sum, x) => sum + x.amountUSD, 0);
    const income = filteredSales.reduce((sum, x) => sum + x.amountUSD, 0);
    const pending = filteredTransactions.filter(x => x.paymentStatus === 'Pendiente').reduce((sum, x) => sum + x.amountUSD, 0);
    return { fixed, operational, purchases, income, pending, outflow: fixed + operational + purchases, balance: income - fixed - operational - purchases };
  }, [filteredTransactions, filteredSales]);

  const updateLine = (index: number, field: keyof PurchaseLine, value: string) => {
    setPurchaseLines(current => current.map((line, i) => i === index ? { ...line, [field]: value } : line));
  };

  const selectedLines = purchaseLines.filter(line => line.productId && Number(line.quantity) > 0 && Number(line.unitCostUSD) > 0);
  const calculatedPurchaseTotal = selectedLines.reduce((sum, line) => sum + Number(line.quantity) * Number(line.unitCostUSD), 0);

  const resetForm = () => {
    setDescription('');
    setSupplier('');
    setSupplierDocument('');
    setAmountUSD('');
    setDate(todayLocal());
    setPaymentStatus('Pagado');
    setDueDate('');
    setIsRecurring(false);
    setRecurrence('Mensual');
    setNotes('');
    setPurchaseLines([{ productId: '', search: '', quantity: '1', unitCostUSD: '' }]);
    setInventoryUpdated(true);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const purchase = type === 'inventory_purchase';
      const parsedRate = Number(rate);
      const itemPayload = purchase ? selectedLines.map(line => {
        const product = products.find(p => p.id === Number(line.productId));
        return {
          productId: Number(line.productId),
          productName: product?.name || '',
          barcode: product?.barcode || '',
          quantity: Number(line.quantity),
          unitCostUSD: Number(line.unitCostUSD),
        };
      }) : [];
      const total = purchase && selectedLines.length > 0 ? calculatedPurchaseTotal : Number(amountUSD);
      if (purchase && inventoryUpdated && itemPayload.length === 0) {
        throw new Error('Agrega productos y cantidades para actualizar el inventario.');
      }
      if (!Number.isFinite(total) || total <= 0) throw new Error('El monto debe ser mayor que cero.');

      const response = await fetch('/api/finance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          category,
          description,
          supplier,
          supplierDocument,
          amountUSD: total,
          exchangeRate: parsedRate,
          date,
          paymentStatus,
          dueDate,
          isRecurring,
          recurrence,
          inventoryUpdated: purchase && inventoryUpdated,
          items: itemPayload,
          notes,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data?.success) throw new Error(data?.error || 'No se pudo registrar el movimiento.');

      setSuccess(purchase
        ? (inventoryUpdated ? 'Compra registrada y existencias actualizadas correctamente.' : 'Compra registrada en Finanzas sin modificar las existencias.')
        : 'Gasto registrado correctamente.');
      resetForm();
      setIsFormModalOpen(false);
      await loadFinance();
      if (purchase && inventoryUpdated) onProductsUpdated();
    } catch (err: any) {
      setError(err?.message || 'No se pudo guardar el movimiento.');
    } finally {
      setSaving(false);
    }
  };

  const exportFinance = () => {
    const headers = ['ID', 'Fecha', 'Tipo', 'Categoría', 'Descripción', 'Proveedor', 'Documento proveedor', 'Monto USD', 'Tasa', 'Monto Bs', 'Estado de pago', 'Vencimiento', 'Recurrente', 'Periodicidad', 'Actualizó inventario', 'Detalle de productos'];
    const rows = [
      ...filteredTransactions.map(item => [
        item.id, item.date, typeLabel(item.type), item.category, item.description, item.supplier,
        item.supplierDocument, item.amountUSD.toFixed(2), item.exchangeRate, item.amountVES.toFixed(2),
        item.paymentStatus, item.dueDate, item.isRecurring ? 'Sí' : 'No', item.recurrence,
        item.inventoryUpdated ? 'Sí' : 'No',
        item.items.map(line => `${line.productName} x ${line.quantity} @ ${line.unitCostUSD}`).join(' | '),
      ]),
      ...filteredSales.map(sale => [
        `V-${sale.id}`, String(sale.date || '').slice(0, 10), 'Ingreso por venta', 'Ventas POS',
        `Venta #${sale.id}`, '', '', sale.amountUSD.toFixed(2), '', sale.amountVES.toFixed(2),
        'Registrado', '', 'No', '', 'No', '',
      ]),
    ];
    downloadExcelCsv(`finanzas-winnova-${todayLocal()}.csv`, headers, rows);
  };

  const printFinance = () => {
    const tableRows = [
      ...filteredTransactions.map(item => `<tr><td>${item.id}</td><td>${item.date}</td><td>${typeLabel(item.type)}</td><td>${item.description}</td><td>${item.supplier || '—'}</td><td>${money(item.amountUSD)}</td><td>${item.paymentStatus}</td></tr>`),
      ...filteredSales.map(sale => `<tr><td>V-${sale.id}</td><td>${String(sale.date || '').slice(0, 10)}</td><td>Ingreso por venta</td><td>Venta POS</td><td>—</td><td>${money(sale.amountUSD)}</td><td>Registrado</td></tr>`),
    ].join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Informe financiero WINNOVA</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#172033}h1{margin:0 0 6px}p{color:#64748b;font-size:12px}table{border-collapse:collapse;width:100%;margin-top:20px;font-size:11px}th,td{border:1px solid #cbd5e1;padding:8px;text-align:left}th{background:#e2e8f0}.totals{margin-top:16px;font-weight:bold}</style></head><body><h1>WINNOVA ELECTRONIC · Informe financiero</h1><p>Período: ${fromDate || 'Inicio'} al ${toDate || 'Hoy'} · Generado: ${todayLocal()}</p><p>Ingresos por ventas: ${money(totals.income)} · Gastos fijos: ${money(totals.fixed)} · Gastos operativos: ${money(totals.operational)} · Compras: ${money(totals.purchases)} · Balance registrado: ${money(totals.balance)}</p><table><thead><tr><th>ID</th><th>Fecha</th><th>Tipo</th><th>Descripción</th><th>Proveedor</th><th>Monto USD</th><th>Estado</th></tr></thead><tbody>${tableRows}</tbody></table></body></html>`;
    const popup = window.open('', '_blank', 'width=1100,height=750');
    if (!popup) { setError('Permite las ventanas emergentes para imprimir el informe.'); return; }
    popup.document.open(); popup.document.write(html); popup.document.close();
    popup.onload = () => { popup.focus(); popup.print(); };
  };

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-600">Control administrativo</p>
          <h2 className="mt-1 text-xl font-black text-slate-900">Finanzas WINNOVA</h2>
          <p className="mt-1 text-xs text-slate-500">Gastos fijos, gastos operativos, compras y movimientos de inventario.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setIsFormModalOpen(true)} className="rounded-xl bg-blue-700 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-800">＋ Registrar movimiento</button>
          <button type="button" onClick={loadFinance} disabled={loading} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">↻ Actualizar</button>
          <button type="button" onClick={exportFinance} className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800">↓ Excel (CSV)</button>
          <button type="button" onClick={printFinance} className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800">Imprimir</button>
        </div>
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">{error}</div>}
      {success && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">{success}</div>}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <div className="rounded-2xl bg-blue-50 p-4"><p className="text-[10px] font-bold uppercase text-blue-700">Ingresos por ventas</p><p className="mt-2 text-xl font-black text-blue-950">{money(totals.income)}</p></div>
        <div className="rounded-2xl bg-amber-50 p-4"><p className="text-[10px] font-bold uppercase text-amber-700">Gastos fijos</p><p className="mt-2 text-xl font-black text-amber-950">{money(totals.fixed)}</p></div>
        <div className="rounded-2xl bg-orange-50 p-4"><p className="text-[10px] font-bold uppercase text-orange-700">Gastos operativos</p><p className="mt-2 text-xl font-black text-orange-950">{money(totals.operational)}</p></div>
        <div className="rounded-2xl bg-violet-50 p-4"><p className="text-[10px] font-bold uppercase text-violet-700">Compras inventario</p><p className="mt-2 text-xl font-black text-violet-950">{money(totals.purchases)}</p></div>
        <div className="col-span-2 rounded-2xl bg-slate-900 p-4 text-white xl:col-span-1"><p className="text-[10px] font-bold uppercase text-slate-300">Balance registrado</p><p className="mt-2 text-xl font-black">{money(totals.balance)}</p><p className="mt-1 text-[9px] text-slate-300">Ventas menos gastos y compras</p></div>
      </div>
      <div className="text-[10px] text-slate-500">Pendiente de pago: <strong className="text-amber-700">{money(totals.pending)}</strong>. Las compras de inventario se muestran separadas de los gastos operativos para no confundirlas con el costo de mercancía vendida.</div>

      <div className="grid grid-cols-1 gap-5">


        <div className="min-w-0 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between"><div><h3 className="font-extrabold text-slate-900">Movimientos registrados</h3><p className="text-[10px] text-slate-500">Consulta y exporta por período y tipo.</p></div><span className="text-[10px] font-bold text-slate-500">{filteredTransactions.length} registros</span></div>
          <input type="search" value={transactionSearch} onChange={e => setTransactionSearch(e.target.value)} placeholder="Buscar gasto, proveedor o producto..." className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
          <div className="grid grid-cols-2 gap-2"><label className="text-[10px] font-bold text-slate-600">Desde<input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-xs" /></label><label className="text-[10px] font-bold text-slate-600">Hasta<input type="date" value={toDate} onChange={e => setToDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-xs" /></label></div>
          <select value={filterType} onChange={e => setFilterType(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"><option value="all">Todos los movimientos</option><option value="fixed_expense">Gastos fijos</option><option value="operational_expense">Gastos operativos</option><option value="inventory_purchase">Compras de inventario</option></select>
          <div className="max-h-[430px] space-y-2 overflow-y-auto overscroll-contain pr-1">
            {loading ? <div className="py-10 text-center text-xs text-slate-400">Cargando movimientos financieros…</div> : filteredTransactions.length === 0 ? <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-400">No hay movimientos en este período.</div> : filteredTransactions.map(item => <article key={item.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="rounded-md bg-slate-100 px-2 py-1 text-[9px] font-bold text-slate-700">#{item.id}</span><span className="text-[9px] font-bold text-blue-700">{typeLabel(item.type)}</span><span className={`rounded-md px-2 py-1 text-[9px] font-bold ${item.paymentStatus === 'Pagado' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{item.paymentStatus}</span></div><h4 className="mt-2 break-words text-xs font-extrabold text-slate-900">{item.description}</h4><p className="mt-1 text-[10px] text-slate-500">{item.date} · {item.category}{item.supplier ? ` · ${item.supplier}` : ''}</p></div><div className="shrink-0 text-right"><p className="text-sm font-black text-slate-900">{money(item.amountUSD)}</p><p className="text-[9px] text-slate-500">Bs. {item.amountVES.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p></div></div>
              {item.type === 'fixed_expense' && item.isRecurring && <p className="mt-2 text-[9px] font-bold text-indigo-700">↻ Recurrente: {item.recurrence}</p>}
              {item.type === 'inventory_purchase' && <div className="mt-2 rounded-lg bg-violet-50 p-2"><p className="text-[9px] font-bold text-violet-800">{item.inventoryUpdated ? '✓ Existencias actualizadas' : 'Compra registrada sin actualizar stock'}</p>{item.items.map(line => <p key={line.id} className="mt-1 text-[9px] text-violet-900">{line.productName} · {line.quantity} × {money(line.unitCostUSD)}</p>)}</div>}
              {item.paymentStatus === 'Pendiente' && item.dueDate && <p className="mt-2 text-[9px] text-amber-700">Vence: {item.dueDate}</p>}
              {item.notes && <p className="mt-2 text-[9px] text-slate-500">{item.notes}</p>}
            </article>)}
          </div>
        </div>
      </div>

      <AppModal
        isOpen={isFormModalOpen}
        onClose={() => { if (!saving) setIsFormModalOpen(false); }}
        title="Registrar movimiento financiero"
        description="Completa los datos del gasto o compra. La operación conservará el flujo actual de Finanzas."
        panelClassName="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-2xl"
        bodyClassName="max-h-[calc(94vh-78px)] overflow-y-auto p-4 sm:p-5"
      >
        <form onSubmit={submit} className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <p className="text-[10px] text-slate-500">Los datos quedan guardados en SQLite Cloud.</p>
          <label className="block text-[10px] font-bold text-slate-600">Tipo de movimiento
            <select value={type} onChange={e => { const next = e.target.value as FinanceTransaction['type']; setType(next); setCategory(next === 'fixed_expense' ? 'Servicios' : next === 'inventory_purchase' ? 'Mercancía' : 'Transporte'); }} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs">
              <option value="fixed_expense">Gasto fijo</option><option value="operational_expense">Gasto operativo</option><option value="inventory_purchase">Compra de inventario</option>
            </select>
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="text-[10px] font-bold text-slate-600">Categoría<input value={category} onChange={e => setCategory(e.target.value)} required className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" placeholder="Ej. Alquiler" /></label>
            <label className="text-[10px] font-bold text-slate-600">Fecha<input type="date" value={date} onChange={e => setDate(e.target.value)} required className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" /></label>
          </div>
          <label className="block text-[10px] font-bold text-slate-600">Descripción<input value={description} onChange={e => setDescription(e.target.value)} required placeholder="Ej. Pago de alquiler del local" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" /></label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="text-[10px] font-bold text-slate-600">Proveedor / Beneficiario<input value={supplier} onChange={e => setSupplier(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" placeholder="Nombre" /></label>
            <label className="text-[10px] font-bold text-slate-600">RIF / Documento<input value={supplierDocument} onChange={e => setSupplierDocument(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" placeholder="Opcional" /></label>
          </div>

          {type === 'inventory_purchase' && <div className="space-y-3 rounded-xl border border-violet-200 bg-violet-50/70 p-3">
            <div><p className="text-xs font-extrabold text-violet-950">Detalle de mercancía</p><p className="mt-1 text-[10px] text-violet-800">Selecciona productos y costos unitarios. El total se calcula automáticamente.</p></div>
            {purchaseLines.map((line, index) => {
              const matchingProducts = products
                .filter(product => {
                  const query = line.search.trim().toLocaleLowerCase();
                  if (!query || line.productId) return false;
                  return `${product.name} ${product.barcode || ''}`.toLocaleLowerCase().includes(query);
                })
                .slice(0, 8);
              const selectedProduct = products.find(product => product.id === Number(line.productId));
              return <div key={index} className="grid grid-cols-1 gap-2 rounded-xl bg-white p-2 sm:grid-cols-[minmax(0,1fr)_82px_100px_auto]">
                <div className="relative min-w-0">
                  <input
                    type="search"
                    value={line.search}
                    onChange={e => {
                      updateLine(index, 'search', e.target.value);
                      updateLine(index, 'productId', '');
                    }}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-[10px]"
                    placeholder="Buscar producto por nombre o código de barras..."
                    aria-label="Buscar producto por nombre o código de barras"
                    autoComplete="off"
                  />
                  {matchingProducts.length > 0 && <div className="mt-1 max-h-40 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-sm">
                    {matchingProducts.map(product => <button
                      key={product.id}
                      type="button"
                      onClick={() => {
                        updateLine(index, 'productId', String(product.id));
                        updateLine(index, 'search', `${product.name}${product.barcode ? ` · ${product.barcode}` : ''}`);
                      }}
                      className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-left text-[10px] last:border-b-0 hover:bg-violet-50"
                    >
                      <span className="min-w-0 truncate font-semibold text-slate-800">{product.name}</span>
                      <span className="shrink-0 text-slate-500">{product.barcode || `ID ${product.id}`}</span>
                    </button>)}
                  </div>}
                  {!line.productId && line.search.trim() && matchingProducts.length === 0 && <p className="mt-1 text-[9px] text-slate-500">No se encontraron productos con ese nombre o código.</p>}
                  {selectedProduct && <p className="mt-1 text-[9px] font-semibold text-emerald-700">Seleccionado · Stock actual: {selectedProduct.stock}</p>}
                </div>
                <input aria-label="Cantidad" type="number" min="0.001" step="0.001" value={line.quantity} onChange={e => updateLine(index, 'quantity', e.target.value)} className="rounded-lg border border-slate-200 px-2 py-2 text-[10px]" placeholder="Cantidad" />
                <input aria-label="Costo unitario USD" type="number" min="0" step="0.01" value={line.unitCostUSD} onChange={e => updateLine(index, 'unitCostUSD', e.target.value)} className="rounded-lg border border-slate-200 px-2 py-2 text-[10px]" placeholder="Costo USD" />
                <button type="button" onClick={() => setPurchaseLines(current => current.length === 1 ? [{ productId: '', search: '', quantity: '1', unitCostUSD: '' }] : current.filter((_, i) => i !== index))} className="rounded-lg px-2 text-xs font-bold text-rose-600 hover:bg-rose-50">✕</button>
              </div>;
            })}
            <button type="button" onClick={() => setPurchaseLines(current => [...current, { productId: '', search: '', quantity: '1', unitCostUSD: '' }])} className="rounded-lg border border-violet-200 bg-white px-3 py-2 text-[10px] font-bold text-violet-800">＋ Agregar otro producto</button>
            <div className="flex items-center justify-between border-t border-violet-200 pt-2 text-xs"><span className="font-bold text-violet-900">Total calculado</span><strong className="text-lg text-violet-950">{money(calculatedPurchaseTotal)}</strong></div>
            <div className="space-y-2 rounded-lg bg-white p-3">
              <p className="text-[10px] font-extrabold text-slate-700">¿Deseas actualizar las existencias?</p>
              <div className="flex flex-wrap gap-4 text-xs"><label className="flex items-center gap-2"><input type="radio" name="inventoryUpdated" checked={inventoryUpdated} onChange={() => setInventoryUpdated(true)} />Sí, actualizar inventario</label><label className="flex items-center gap-2"><input type="radio" name="inventoryUpdated" checked={!inventoryUpdated} onChange={() => setInventoryUpdated(false)} />No, solo registrar gasto</label></div>
              {inventoryUpdated && <p className="text-[10px] text-emerald-700">Se sumarán las cantidades y se actualizará el costo promedio del producto. El precio de venta no se modifica.</p>}
            </div>
          </div>}

          {!(type === 'inventory_purchase' && selectedLines.length > 0) && <label className="block text-[10px] font-bold text-slate-600">Monto total USD<input type="number" min="0.01" step="0.01" value={amountUSD} onChange={e => setAmountUSD(e.target.value)} required={!(type === 'inventory_purchase' && selectedLines.length > 0)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" placeholder="0.00" /></label>}
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[10px] font-bold text-slate-600">Tasa USD / Bs<input type="number" min="0.0001" step="any" inputMode="decimal" value={rate} onChange={e => setRate(e.target.value)} required className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" /></label>
            <label className="text-[10px] font-bold text-slate-600">Estado de pago<select value={paymentStatus} onChange={e => setPaymentStatus(e.target.value as 'Pagado' | 'Pendiente')} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs"><option>Pagado</option><option>Pendiente</option></select></label>
          </div>
          {paymentStatus === 'Pendiente' && <label className="block text-[10px] font-bold text-slate-600">Fecha de vencimiento<input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" /></label>}
          {type === 'fixed_expense' && <div className="rounded-xl border border-slate-200 bg-white p-3"><label className="flex items-center gap-2 text-xs font-bold text-slate-700"><input type="checkbox" checked={isRecurring} onChange={e => setIsRecurring(e.target.checked)} />Este gasto es recurrente</label>{isRecurring && <><p className="mt-2 text-[9px] text-indigo-700">La periodicidad queda registrada como referencia; el sistema no crea gastos futuros automáticamente.</p><label className="mt-2 block text-[10px] font-bold text-slate-600">Periodicidad<select value={recurrence} onChange={e => setRecurrence(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"><option>Semanal</option><option>Mensual</option><option>Anual</option></select></label></>}</div>}
          <label className="block text-[10px] font-bold text-slate-600">Observaciones<textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" placeholder="Notas o referencia del comprobante" /></label>
          <button disabled={saving} className="w-full rounded-xl bg-blue-700 py-3 text-xs font-black text-white shadow-sm hover:bg-blue-800 disabled:opacity-50">{saving ? 'Guardando movimiento…' : 'Guardar movimiento financiero'}</button>
        </form>
      </AppModal>

      <p className="text-[10px] leading-relaxed text-slate-500">Nota: el balance mostrado resta gastos y compras de las ventas registradas en el POS. No equivale a efectivo disponible ni a utilidad contable, porque puede incluir ventas a crédito y no descuenta el costo de los productos vendidos. Las compras de mercancía se mantienen separadas para calcular correctamente el costo de ventas cuando se prepare un estado de resultados completo.</p>
    </section>
  );
}
  stock: number;
  costPrice: number;
  unitType?: 'unit' | 'kg';
  active?: boolean;
};

type PurchaseLine = {
  productId: string;
  search: string;
  quantity: string;
  unitCostUSD: string;
};

type FinanceItem = {
  id: number;
  productId: number | null;
  productName: string;
  barcode: string;
  quantity: number;
  unitCostUSD: number;
  subtotalUSD: number;
};

type FinanceTransaction = {
  id: number;
  type: 'fixed_expense' | 'operational_expense' | 'inventory_purchase';
  category: string;
  description: string;
  supplier: string;
  supplierDocument: string;
  amountUSD: number;
  exchangeRate: number;
  amountVES: number;
  date: string;
  paymentStatus: 'Pagado' | 'Pendiente';
  dueDate: string;
  isRecurring: boolean;
  recurrence: string;
  inventoryUpdated: boolean;
  notes: string;
  items: FinanceItem[];
};

type SaleIncome = { id: number; amountUSD: number; amountVES: number; date: string };

const todayLocal = () => {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
};

const money = (value: number) => `$${(Number(value) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const typeLabel = (type: FinanceTransaction['type']) => {
  if (type === 'fixed_expense') return 'Gasto fijo';
  if (type === 'inventory_purchase') return 'Compra de inventario';
  return 'Gasto operativo';
};

export default function FinanceModule({
  products,
  exchangeRate,
  onProductsUpdated,
}: {
  products: FinanceProduct[];
  exchangeRate: number;
  onProductsUpdated: () => void;
}) {
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [sales, setSales] = useState<SaleIncome[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);

  const [type, setType] = useState<FinanceTransaction['type']>('fixed_expense');
  const [category, setCategory] = useState('Servicios');
  const [description, setDescription] = useState('');
  const [supplier, setSupplier] = useState('');
  const [supplierDocument, setSupplierDocument] = useState('');
  const [amountUSD, setAmountUSD] = useState('');
  const [date, setDate] = useState(todayLocal());
  const [rate, setRate] = useState(String(exchangeRate || ''));
  const [paymentStatus, setPaymentStatus] = useState<'Pagado' | 'Pendiente'>('Pagado');
  const [dueDate, setDueDate] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrence, setRecurrence] = useState('Mensual');
  const [notes, setNotes] = useState('');
  const [inventoryUpdated, setInventoryUpdated] = useState(true);
  const [purchaseLines, setPurchaseLines] = useState<PurchaseLine[]>([
    { productId: '', search: '', quantity: '1', unitCostUSD: '' },
  ]);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [transactionSearch, setTransactionSearch] = useState('');

  const loadFinance = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/finance', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data?.success) {
        throw new Error(data?.error || 'No se pudieron cargar los movimientos financieros.');
      }
      setTransactions(Array.isArray(data.transactions) ? data.transactions : []);
      setSales(Array.isArray(data.sales) ? data.sales : []);
    } catch (err: any) {
      setError(err?.message || 'Error consultando Finanzas.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setRate(String(exchangeRate || ''));
  }, [exchangeRate]);

  useEffect(() => {
    loadFinance();
  }, []);

  const filteredTransactions = useMemo(() => transactions.filter(item => {
    if (fromDate && item.date < fromDate) return false;
    if (toDate && item.date > toDate) return false;
    if (filterType !== 'all' && item.type !== filterType) return false;
    const query = transactionSearch.trim().toLocaleLowerCase();
    if (query) {
      const searchable = [
        item.description, item.category, item.supplier, item.supplierDocument,
        ...item.items.flatMap(line => [line.productName, line.barcode]),
      ].join(' ').toLocaleLowerCase();
      if (!searchable.includes(query)) return false;
    }
    return true;
  }), [transactions, fromDate, toDate, filterType, transactionSearch]);

  const filteredSales = useMemo(() => sales.filter(item => {
    const saleDate = String(item.date || '').slice(0, 10);
    if (fromDate && saleDate < fromDate) return false;
    if (toDate && saleDate > toDate) return false;
    return true;
  }), [sales, fromDate, toDate]);

  const totals = useMemo(() => {
    const fixed = filteredTransactions.filter(x => x.type === 'fixed_expense').reduce((sum, x) => sum + x.amountUSD, 0);
    const operational = filteredTransactions.filter(x => x.type === 'operational_expense').reduce((sum, x) => sum + x.amountUSD, 0);
    const purchases = filteredTransactions.filter(x => x.type === 'inventory_purchase').reduce((sum, x) => sum + x.amountUSD, 0);
    const income = filteredSales.reduce((sum, x) => sum + x.amountUSD, 0);
    const pending = filteredTransactions.filter(x => x.paymentStatus === 'Pendiente').reduce((sum, x) => sum + x.amountUSD, 0);
    return { fixed, operational, purchases, income, pending, outflow: fixed + operational + purchases, balance: income - fixed - operational - purchases };
  }, [filteredTransactions, filteredSales]);

  const updateLine = (index: number, field: keyof PurchaseLine, value: string) => {
    setPurchaseLines(current => current.map((line, i) => i === index ? { ...line, [field]: value } : line));
  };

  const selectedLines = purchaseLines.filter(line => line.productId && Number(line.quantity) > 0 && Number(line.unitCostUSD) > 0);
  const calculatedPurchaseTotal = selectedLines.reduce((sum, line) => sum + Number(line.quantity) * Number(line.unitCostUSD), 0);

  const resetForm = () => {
    setDescription('');
    setSupplier('');
    setSupplierDocument('');
    setAmountUSD('');
    setDate(todayLocal());
    setPaymentStatus('Pagado');
    setDueDate('');
    setIsRecurring(false);
    setRecurrence('Mensual');
    setNotes('');
    setPurchaseLines([{ productId: '', search: '', quantity: '1', unitCostUSD: '' }]);
    setInventoryUpdated(true);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const purchase = type === 'inventory_purchase';
      const parsedRate = Number(rate);
      const itemPayload = purchase ? selectedLines.map(line => {
        const product = products.find(p => p.id === Number(line.productId));
        return {
          productId: Number(line.productId),
          productName: product?.name || '',
          barcode: product?.barcode || '',
          quantity: Number(line.quantity),
          unitCostUSD: Number(line.unitCostUSD),
        };
      }) : [];
      const total = purchase && selectedLines.length > 0 ? calculatedPurchaseTotal : Number(amountUSD);
      if (purchase && inventoryUpdated && itemPayload.length === 0) {
        throw new Error('Agrega productos y cantidades para actualizar el inventario.');
      }
      if (!Number.isFinite(total) || total <= 0) throw new Error('El monto debe ser mayor que cero.');

      const response = await fetch('/api/finance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          category,
          description,
          supplier,
          supplierDocument,
          amountUSD: total,
          exchangeRate: parsedRate,
          date,
          paymentStatus,
          dueDate,
          isRecurring,
          recurrence,
          inventoryUpdated: purchase && inventoryUpdated,
          items: itemPayload,
          notes,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data?.success) throw new Error(data?.error || 'No se pudo registrar el movimiento.');

      setSuccess(purchase
        ? (inventoryUpdated ? 'Compra registrada y existencias actualizadas correctamente.' : 'Compra registrada en Finanzas sin modificar las existencias.')
        : 'Gasto registrado correctamente.');
      resetForm();
      setIsFormModalOpen(false);
      await loadFinance();
      if (purchase && inventoryUpdated) onProductsUpdated();
    } catch (err: any) {
      setError(err?.message || 'No se pudo guardar el movimiento.');
    } finally {
      setSaving(false);
    }
  };

  const exportFinance = () => {
    const headers = ['ID', 'Fecha', 'Tipo', 'Categoría', 'Descripción', 'Proveedor', 'Documento proveedor', 'Monto USD', 'Tasa', 'Monto Bs', 'Estado de pago', 'Vencimiento', 'Recurrente', 'Periodicidad', 'Actualizó inventario', 'Detalle de productos'];
    const rows = [
      ...filteredTransactions.map(item => [
        item.id, item.date, typeLabel(item.type), item.category, item.description, item.supplier,
        item.supplierDocument, item.amountUSD.toFixed(2), item.exchangeRate, item.amountVES.toFixed(2),
        item.paymentStatus, item.dueDate, item.isRecurring ? 'Sí' : 'No', item.recurrence,
        item.inventoryUpdated ? 'Sí' : 'No',
        item.items.map(line => `${line.productName} x ${line.quantity} @ ${line.unitCostUSD}`).join(' | '),
      ]),
      ...filteredSales.map(sale => [
        `V-${sale.id}`, String(sale.date || '').slice(0, 10), 'Ingreso por venta', 'Ventas POS',
        `Venta #${sale.id}`, '', '', sale.amountUSD.toFixed(2), '', sale.amountVES.toFixed(2),
        'Registrado', '', 'No', '', 'No', '',
      ]),
    ];
    downloadExcelCsv(`finanzas-winnova-${todayLocal()}.csv`, headers, rows);
  };

  const printFinance = () => {
    const tableRows = [
      ...filteredTransactions.map(item => `<tr><td>${item.id}</td><td>${item.date}</td><td>${typeLabel(item.type)}</td><td>${item.description}</td><td>${item.supplier || '—'}</td><td>${money(item.amountUSD)}</td><td>${item.paymentStatus}</td></tr>`),
      ...filteredSales.map(sale => `<tr><td>V-${sale.id}</td><td>${String(sale.date || '').slice(0, 10)}</td><td>Ingreso por venta</td><td>Venta POS</td><td>—</td><td>${money(sale.amountUSD)}</td><td>Registrado</td></tr>`),
    ].join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Informe financiero WINNOVA</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#172033}h1{margin:0 0 6px}p{color:#64748b;font-size:12px}table{border-collapse:collapse;width:100%;margin-top:20px;font-size:11px}th,td{border:1px solid #cbd5e1;padding:8px;text-align:left}th{background:#e2e8f0}.totals{margin-top:16px;font-weight:bold}</style></head><body><h1>WINNOVA ELECTRONIC · Informe financiero</h1><p>Período: ${fromDate || 'Inicio'} al ${toDate || 'Hoy'} · Generado: ${todayLocal()}</p><p>Ingresos por ventas: ${money(totals.income)} · Gastos fijos: ${money(totals.fixed)} · Gastos operativos: ${money(totals.operational)} · Compras: ${money(totals.purchases)} · Balance registrado: ${money(totals.balance)}</p><table><thead><tr><th>ID</th><th>Fecha</th><th>Tipo</th><th>Descripción</th><th>Proveedor</th><th>Monto USD</th><th>Estado</th></tr></thead><tbody>${tableRows}</tbody></table></body></html>`;
    const popup = window.open('', '_blank', 'width=1100,height=750');
    if (!popup) { setError('Permite las ventanas emergentes para imprimir el informe.'); return; }
    popup.document.open(); popup.document.write(html); popup.document.close();
    popup.onload = () => { popup.focus(); popup.print(); };
  };

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-600">Control administrativo</p>
          <h2 className="mt-1 text-xl font-black text-slate-900">Finanzas WINNOVA</h2>
          <p className="mt-1 text-xs text-slate-500">Gastos fijos, gastos operativos, compras y movimientos de inventario.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setIsFormModalOpen(true)} className="rounded-xl bg-blue-700 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-800">＋ Registrar movimiento</button>
          <button type="button" onClick={loadFinance} disabled={loading} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">↻ Actualizar</button>
          <button type="button" onClick={exportFinance} className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800">↓ Excel (CSV)</button>
          <button type="button" onClick={printFinance} className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800">Imprimir</button>
        </div>
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">{error}</div>}
      {success && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">{success}</div>}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <div className="rounded-2xl bg-blue-50 p-4"><p className="text-[10px] font-bold uppercase text-blue-700">Ingresos por ventas</p><p className="mt-2 text-xl font-black text-blue-950">{money(totals.income)}</p></div>
        <div className="rounded-2xl bg-amber-50 p-4"><p className="text-[10px] font-bold uppercase text-amber-700">Gastos fijos</p><p className="mt-2 text-xl font-black text-amber-950">{money(totals.fixed)}</p></div>
        <div className="rounded-2xl bg-orange-50 p-4"><p className="text-[10px] font-bold uppercase text-orange-700">Gastos operativos</p><p className="mt-2 text-xl font-black text-orange-950">{money(totals.operational)}</p></div>
        <div className="rounded-2xl bg-violet-50 p-4"><p className="text-[10px] font-bold uppercase text-violet-700">Compras inventario</p><p className="mt-2 text-xl font-black text-violet-950">{money(totals.purchases)}</p></div>
        <div className="col-span-2 rounded-2xl bg-slate-900 p-4 text-white xl:col-span-1"><p className="text-[10px] font-bold uppercase text-slate-300">Balance registrado</p><p className="mt-2 text-xl font-black">{money(totals.balance)}</p><p className="mt-1 text-[9px] text-slate-300">Ventas menos gastos y compras</p></div>
      </div>
      <div className="text-[10px] text-slate-500">Pendiente de pago: <strong className="text-amber-700">{money(totals.pending)}</strong>. Las compras de inventario se muestran separadas de los gastos operativos para no confundirlas con el costo de mercancía vendida.</div>

      <div className="grid grid-cols-1 gap-5">


        <div className="min-w-0 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between"><div><h3 className="font-extrabold text-slate-900">Movimientos registrados</h3><p className="text-[10px] text-slate-500">Consulta y exporta por período y tipo.</p></div><span className="text-[10px] font-bold text-slate-500">{filteredTransactions.length} registros</span></div>
          <input type="search" value={transactionSearch} onChange={e => setTransactionSearch(e.target.value)} placeholder="Buscar gasto, proveedor o producto..." className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
          <div className="grid grid-cols-2 gap-2"><label className="text-[10px] font-bold text-slate-600">Desde<input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-xs" /></label><label className="text-[10px] font-bold text-slate-600">Hasta<input type="date" value={toDate} onChange={e => setToDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-xs" /></label></div>
          <select value={filterType} onChange={e => setFilterType(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"><option value="all">Todos los movimientos</option><option value="fixed_expense">Gastos fijos</option><option value="operational_expense">Gastos operativos</option><option value="inventory_purchase">Compras de inventario</option></select>
          <div className="max-h-[430px] space-y-2 overflow-y-auto overscroll-contain pr-1">
            {loading ? <div className="py-10 text-center text-xs text-slate-400">Cargando movimientos financieros…</div> : filteredTransactions.length === 0 ? <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-400">No hay movimientos en este período.</div> : filteredTransactions.map(item => <article key={item.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="rounded-md bg-slate-100 px-2 py-1 text-[9px] font-bold text-slate-700">#{item.id}</span><span className="text-[9px] font-bold text-blue-700">{typeLabel(item.type)}</span><span className={`rounded-md px-2 py-1 text-[9px] font-bold ${item.paymentStatus === 'Pagado' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{item.paymentStatus}</span></div><h4 className="mt-2 break-words text-xs font-extrabold text-slate-900">{item.description}</h4><p className="mt-1 text-[10px] text-slate-500">{item.date} · {item.category}{item.supplier ? ` · ${item.supplier}` : ''}</p></div><div className="shrink-0 text-right"><p className="text-sm font-black text-slate-900">{money(item.amountUSD)}</p><p className="text-[9px] text-slate-500">Bs. {item.amountVES.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p></div></div>
              {item.type === 'fixed_expense' && item.isRecurring && <p className="mt-2 text-[9px] font-bold text-indigo-700">↻ Recurrente: {item.recurrence}</p>}
              {item.type === 'inventory_purchase' && <div className="mt-2 rounded-lg bg-violet-50 p-2"><p className="text-[9px] font-bold text-violet-800">{item.inventoryUpdated ? '✓ Existencias actualizadas' : 'Compra registrada sin actualizar stock'}</p>{item.items.map(line => <p key={line.id} className="mt-1 text-[9px] text-violet-900">{line.productName} · {line.quantity} × {money(line.unitCostUSD)}</p>)}</div>}
              {item.paymentStatus === 'Pendiente' && item.dueDate && <p className="mt-2 text-[9px] text-amber-700">Vence: {item.dueDate}</p>}
              {item.notes && <p className="mt-2 text-[9px] text-slate-500">{item.notes}</p>}
            </article>)}
          </div>
        </div>
      </div>

      <AppModal
        isOpen={isFormModalOpen}
        onClose={() => { if (!saving) setIsFormModalOpen(false); }}
        title="Registrar movimiento financiero"
        description="Completa los datos del gasto o compra. La operación conservará el flujo actual de Finanzas."
        panelClassName="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-2xl"
        bodyClassName="max-h-[calc(94vh-78px)] overflow-y-auto p-4 sm:p-5"
      >
        <form onSubmit={submit} className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <p className="text-[10px] text-slate-500">Los datos quedan guardados en SQLite Cloud.</p>
          <label className="block text-[10px] font-bold text-slate-600">Tipo de movimiento
            <select value={type} onChange={e => { const next = e.target.value as FinanceTransaction['type']; setType(next); setCategory(next === 'fixed_expense' ? 'Servicios' : next === 'inventory_purchase' ? 'Mercancía' : 'Transporte'); }} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs">
              <option value="fixed_expense">Gasto fijo</option><option value="operational_expense">Gasto operativo</option><option value="inventory_purchase">Compra de inventario</option>
            </select>
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="text-[10px] font-bold text-slate-600">Categoría<input value={category} onChange={e => setCategory(e.target.value)} required className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" placeholder="Ej. Alquiler" /></label>
            <label className="text-[10px] font-bold text-slate-600">Fecha<input type="date" value={date} onChange={e => setDate(e.target.value)} required className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" /></label>
          </div>
          <label className="block text-[10px] font-bold text-slate-600">Descripción<input value={description} onChange={e => setDescription(e.target.value)} required placeholder="Ej. Pago de alquiler del local" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" /></label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="text-[10px] font-bold text-slate-600">Proveedor / Beneficiario<input value={supplier} onChange={e => setSupplier(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" placeholder="Nombre" /></label>
            <label className="text-[10px] font-bold text-slate-600">RIF / Documento<input value={supplierDocument} onChange={e => setSupplierDocument(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" placeholder="Opcional" /></label>
          </div>

          {type === 'inventory_purchase' && <div className="space-y-3 rounded-xl border border-violet-200 bg-violet-50/70 p-3">
            <div><p className="text-xs font-extrabold text-violet-950">Detalle de mercancía</p><p className="mt-1 text-[10px] text-violet-800">Selecciona productos y costos unitarios. El total se calcula automáticamente.</p></div>
            {purchaseLines.map((line, index) => {
              const matchingProducts = products
                .filter(product => {
                  const query = line.search.trim().toLocaleLowerCase();
                  if (!query || line.productId) return false;
                  return `${product.name} ${product.barcode || ''}`.toLocaleLowerCase().includes(query);
                })
                .slice(0, 8);
              const selectedProduct = products.find(product => product.id === Number(line.productId));
              return <div key={index} className="grid grid-cols-1 gap-2 rounded-xl bg-white p-2 sm:grid-cols-[minmax(0,1fr)_82px_100px_auto]">
                <div className="relative min-w-0">
                  <input
                    type="search"
                    value={line.search}
                    onChange={e => {
                      updateLine(index, 'search', e.target.value);
                      updateLine(index, 'productId', '');
                    }}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-[10px]"
                    placeholder="Buscar producto por nombre o código de barras..."
                    aria-label="Buscar producto por nombre o código de barras"
                    autoComplete="off"
                  />
                  {matchingProducts.length > 0 && <div className="mt-1 max-h-40 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-sm">
                    {matchingProducts.map(product => <button
                      key={product.id}
                      type="button"
                      onClick={() => {
                        updateLine(index, 'productId', String(product.id));
                        updateLine(index, 'search', `${product.name}${product.barcode ? ` · ${product.barcode}` : ''}`);
                      }}
                      className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-left text-[10px] last:border-b-0 hover:bg-violet-50"
                    >
                      <span className="min-w-0 truncate font-semibold text-slate-800">{product.name}</span>
                      <span className="shrink-0 text-slate-500">{product.barcode || `ID ${product.id}`}</span>
                    </button>)}
                  </div>}
                  {!line.productId && line.search.trim() && matchingProducts.length === 0 && <p className="mt-1 text-[9px] text-slate-500">No se encontraron productos con ese nombre o código.</p>}
                  {selectedProduct && <p className="mt-1 text-[9px] font-semibold text-emerald-700">Seleccionado · Stock actual: {selectedProduct.stock}</p>}
                </div>
                <input aria-label="Cantidad" type="number" min="0.001" step="0.001" value={line.quantity} onChange={e => updateLine(index, 'quantity', e.target.value)} className="rounded-lg border border-slate-200 px-2 py-2 text-[10px]" placeholder="Cantidad" />
                <input aria-label="Costo unitario USD" type="number" min="0" step="0.01" value={line.unitCostUSD} onChange={e => updateLine(index, 'unitCostUSD', e.target.value)} className="rounded-lg border border-slate-200 px-2 py-2 text-[10px]" placeholder="Costo USD" />
                <button type="button" onClick={() => setPurchaseLines(current => current.length === 1 ? [{ productId: '', search: '', quantity: '1', unitCostUSD: '' }] : current.filter((_, i) => i !== index))} className="rounded-lg px-2 text-xs font-bold text-rose-600 hover:bg-rose-50">✕</button>
              </div>;
            })}
            <button type="button" onClick={() => setPurchaseLines(current => [...current, { productId: '', search: '', quantity: '1', unitCostUSD: '' }])} className="rounded-lg border border-violet-200 bg-white px-3 py-2 text-[10px] font-bold text-violet-800">＋ Agregar otro producto</button>
            <div className="flex items-center justify-between border-t border-violet-200 pt-2 text-xs"><span className="font-bold text-violet-900">Total calculado</span><strong className="text-lg text-violet-950">{money(calculatedPurchaseTotal)}</strong></div>
            <div className="space-y-2 rounded-lg bg-white p-3">
              <p className="text-[10px] font-extrabold text-slate-700">¿Deseas actualizar las existencias?</p>
              <div className="flex flex-wrap gap-4 text-xs"><label className="flex items-center gap-2"><input type="radio" name="inventoryUpdated" checked={inventoryUpdated} onChange={() => setInventoryUpdated(true)} />Sí, actualizar inventario</label><label className="flex items-center gap-2"><input type="radio" name="inventoryUpdated" checked={!inventoryUpdated} onChange={() => setInventoryUpdated(false)} />No, solo registrar gasto</label></div>
              {inventoryUpdated && <p className="text-[10px] text-emerald-700">Se sumarán las cantidades y se actualizará el costo promedio del producto. El precio de venta no se modifica.</p>}
            </div>
          </div>}

          {!(type === 'inventory_purchase' && selectedLines.length > 0) && <label className="block text-[10px] font-bold text-slate-600">Monto total USD<input type="number" min="0.01" step="0.01" value={amountUSD} onChange={e => setAmountUSD(e.target.value)} required={!(type === 'inventory_purchase' && selectedLines.length > 0)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" placeholder="0.00" /></label>}
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[10px] font-bold text-slate-600">Tasa USD / Bs<input type="number" min="0.0001" step="any" inputMode="decimal" value={rate} onChange={e => setRate(e.target.value)} required className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" /></label>
            <label className="text-[10px] font-bold text-slate-600">Estado de pago<select value={paymentStatus} onChange={e => setPaymentStatus(e.target.value as 'Pagado' | 'Pendiente')} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs"><option>Pagado</option><option>Pendiente</option></select></label>
          </div>
          {paymentStatus === 'Pendiente' && <label className="block text-[10px] font-bold text-slate-600">Fecha de vencimiento<input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" /></label>}
          {type === 'fixed_expense' && <div className="rounded-xl border border-slate-200 bg-white p-3"><label className="flex items-center gap-2 text-xs font-bold text-slate-700"><input type="checkbox" checked={isRecurring} onChange={e => setIsRecurring(e.target.checked)} />Este gasto es recurrente</label>{isRecurring && <><p className="mt-2 text-[9px] text-indigo-700">La periodicidad queda registrada como referencia; el sistema no crea gastos futuros automáticamente.</p><label className="mt-2 block text-[10px] font-bold text-slate-600">Periodicidad<select value={recurrence} onChange={e => setRecurrence(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"><option>Semanal</option><option>Mensual</option><option>Anual</option></select></label></>}</div>}
          <label className="block text-[10px] font-bold text-slate-600">Observaciones<textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs" placeholder="Notas o referencia del comprobante" /></label>
          <button disabled={saving} className="w-full rounded-xl bg-blue-700 py-3 text-xs font-black text-white shadow-sm hover:bg-blue-800 disabled:opacity-50">{saving ? 'Guardando movimiento…' : 'Guardar movimiento financiero'}</button>
        </form>
      </AppModal>

      <p className="text-[10px] leading-relaxed text-slate-500">Nota: el balance mostrado resta gastos y compras de las ventas registradas en el POS. No equivale a efectivo disponible ni a utilidad contable, porque puede incluir ventas a crédito y no descuenta el costo de los productos vendidos. Las compras de mercancía se mantienen separadas para calcular correctamente el costo de ventas cuando se prepare un estado de resultados completo.</p>
    </section>
  );
}
