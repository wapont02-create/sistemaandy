import React from 'react';

type ReceiptItem = {
  id: number;
  name: string;
  barcode?: string;
  price: number;
  quantity: number;
  taxable?: boolean;
  unitType?: 'unit' | 'kg';
};

type ReceiptSale = {
  id: number;
  date?: string;
  created_at?: string;
  items: ReceiptItem[];
  subtotalUSD: number;
  ivaUSD: number;
  totalUSD: number;
  totalBs: number;
  exchangeRate: number;
  paymentMethod: string;
  clientName?: string;
  clientDocument?: string;
  clientPhone?: string;
  cashRegisterId?: number;
};

export type ThermalReceiptCompany = {
  name: string;
  rif: string;
  address: string[];
  phone: string;
  seniatEnabled: boolean;
  taxpayerStatus: string;
  contributorCode: string;
  station: string;
  machineSerial: string;
  documentLabel: string;
  ivaRate: number;
  footerMessage: string;
};

export const DEFAULT_RECEIPT_COMPANY: ThermalReceiptCompany = {
  name: 'POS ENTERPRISE',
  rif: '',
  address: [],
  phone: '',
  seniatEnabled: false,
  taxpayerStatus: '',
  contributorCode: '',
  station: '01',
  machineSerial: '',
  documentLabel: 'COMPROBANTE DE VENTA',
  ivaRate: 0.16,
  footerMessage: '¡Gracias por su compra!',
};

function moneyBs(value: number) {
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

function moneyUsd(value: number) {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

function dateParts(value?: string) {
  const date = value ? new Date(value) : new Date();
  const valid = Number.isNaN(date.getTime()) ? new Date() : date;
  return {
    date: new Intl.DateTimeFormat('es-VE', {
      day: '2-digit', month: '2-digit', year: 'numeric',
    }).format(valid),
    time: new Intl.DateTimeFormat('es-VE', {
      hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(valid),
  };
}

export default function ThermalReceipt({
  sale,
  paperWidth,
  company = DEFAULT_RECEIPT_COMPANY,
}: {
  sale: ReceiptSale;
  paperWidth: '58mm' | '80mm';
  company?: ThermalReceiptCompany;
}) {
  const date = dateParts(sale.created_at || sale.date);
  const rate = Number(sale.exchangeRate) || 0;
  const ivaRate = Number(company.ivaRate) || 0;
  const subtotalBs = Number(sale.subtotalUSD || 0) * rate;
  const taxableBaseUSD = (sale.items || []).reduce((sum, item) => sum + (item.taxable ? Number(item.price || 0) * Number(item.quantity || 0) : 0), 0);
  const baseBs = taxableBaseUSD * rate;
  const ivaBs = Number(sale.ivaUSD || 0) * rate;
  const totalBs = Number(sale.totalBs || 0);
  const itemCount = (sale.items || []).reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const credit = String(sale.paymentMethod).toLowerCase().includes('crédito') || String(sale.paymentMethod).toLowerCase().includes('credito');
  const taxLabel = `IVA G${(ivaRate * 100).toFixed(2).replace('.', ',')}%`;
  const documentNumber = String(sale.id).padStart(8, '0');

  return (
    <article className={`thermal-receipt thermal-${paperWidth === '58mm' ? '58' : '80'}`}>
      <header className="tr-center">
        {company.seniatEnabled && <div className="tr-bold">SENIAT</div>}
        {company.rif && <div>RIF: {company.rif}</div>}
        <div className="tr-store">{company.name.trim().toLocaleUpperCase('es-VE')}</div>
        {company.address.filter(Boolean).map((line, index) => <div key={index}>{line}</div>)}
        {company.phone && <div>Telf: {company.phone}</div>}
        {company.taxpayerStatus && <div>Contribuyente: {company.taxpayerStatus}</div>}
        {company.contributorCode && <div>Cod. Contrib.: {company.contributorCode}</div>}
      </header>

      <div className="tr-rule" />
      <div className="tr-row"><span>Est: {company.station || '01'}</span><span>Vend: POS</span></div>
      <div className="tr-row"><span>MX: {company.machineSerial || `CAJA-${sale.cashRegisterId || '01'}`}</span><span>Caja: {sale.cashRegisterId || '01'}</span></div>
      <div className="tr-left tr-client">
        <div>CI/Rif: {sale.clientDocument || '*'}</div>
        <div>{(sale.clientName || 'PERSONAL').toLocaleUpperCase('es-VE')}</div>
        {sale.clientPhone && <div>Tlf: {sale.clientPhone}</div>}
      </div>

      <div className="tr-rule" />
      <div className="tr-center tr-doc">{company.documentLabel}</div>
      <div className="tr-row"><span>{credit ? 'CREDITO' : 'CONTADO'}</span><span>N° {documentNumber}</span></div>
      <div className="tr-row"><span>FECHA: {date.date}</span><span>HORA: {date.time}</span></div>
      <div className="tr-rule" />

      <section className="tr-items">
        {(sale.items || []).map((item, index) => {
          const quantity = Number(item.quantity || 0);
          const unitPrice = Number(item.price || 0);
          const lineUsd = quantity * unitPrice * (item.taxable ? 1 + ivaRate : 1);
          const lineBs = lineUsd * rate;
          const reference = item.barcode || `P${item.id}`;
          const qtyLabel = item.unitType === 'kg' ? `${quantity.toFixed(3)} KG` : `${quantity} X`;
          return (
            <div className="tr-item" key={`${item.id}-${index}`}>
              <div className="tr-row tr-item-ref"><span>{reference}</span><span>Bs {moneyBs(lineBs)}</span></div>
              <div className="tr-row tr-item-name"><span>{qtyLabel} {item.name.toLocaleUpperCase('es-VE')}</span><span>Bs {moneyBs(lineBs)}</span></div>
            </div>
          );
        })}
      </section>

      <div className="tr-rule" />
      <div className="tr-row tr-bold"><span>SUBTTL</span><span>Bs {moneyBs(subtotalBs)}</span></div>
      <div className="tr-row"><span>BI G{(ivaRate * 100).toFixed(2).replace('.', ',')}%</span><span>Bs {moneyBs(baseBs)}</span></div>
      <div className="tr-row"><span>{taxLabel}</span><span>Bs {moneyBs(ivaBs)}</span></div>
      <div className="tr-rule" />
      <div className="tr-row"><span>{String(sale.paymentMethod || 'Pago').toLocaleUpperCase('es-VE')}</span><span>Bs {moneyBs(totalBs)}</span></div>
      <div className="tr-row tr-total"><span>TOTAL</span><span>Bs {moneyBs(totalBs)}</span></div>
      <div className="tr-row"><span># ITEMS: {itemCount}</span><span>${moneyUsd(sale.totalUSD)}</span></div>

      <div className="tr-rule" />
      <footer className="tr-center tr-footer">
        <div>Según el Banco Central de Venezuela la</div>
        <div>Tasa de cambio para el {date.date}</div>
        <div>es de: Bs. {moneyBs(rate)} por 1 Dólar</div>
        <div className="tr-bold">Monto de Fact en Dólares: ${moneyUsd(sale.totalUSD)}</div>
        <div className="tr-serial">{company.machineSerial || `POS-${String(sale.cashRegisterId || 1).padStart(2, '0')}`} · {documentNumber}</div>
        <div className="tr-thanks">{company.footerMessage}</div>
      </footer>
    </article>
  );
}
