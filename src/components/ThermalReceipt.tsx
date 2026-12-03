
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

function safeNumber(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function moneyBs(value: number) {
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeNumber(value));
}

function moneyUsd(value: number) {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeNumber(value));
}

function dateParts(value?: string) {
  const parsed = value ? new Date(value) : new Date();
  const valid = Number.isNaN(parsed.getTime()) ? new Date() : parsed;

  return {
    date: new Intl.DateTimeFormat('es-VE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(valid),

    time: new Intl.DateTimeFormat('es-VE', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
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
  if (!sale) return null;

  const items = sale.items || [];

  const date = dateParts(sale.created_at || sale.date);

  const rate = safeNumber(sale.exchangeRate);
  const ivaRate = safeNumber(company.ivaRate);

  const subtotalUSD = safeNumber(sale.subtotalUSD);
  const ivaUSD = safeNumber(sale.ivaUSD);
  const totalUSD = safeNumber(sale.totalUSD);

  const subtotalBs = subtotalUSD * rate;
  const baseImponibleUSD = items.reduce((sum, item) => {
    if (!item.taxable) return sum;

    return sum +
      safeNumber(item.price) *
      safeNumber(item.quantity);
  }, 0);

  const baseImponibleBs = baseImponibleUSD * rate;
  const ivaBs = ivaUSD * rate;

  const totalBs = safeNumber(sale.totalBs);

  const credit = String(sale.paymentMethod || '')
    .toLowerCase()
    .includes('credito');

  const taxLabel = `IVA G${(ivaRate * 100)
    .toFixed(2)
    .replace('.', ',')}%`;

  const documentNumber = String(sale.id).padStart(8, '0');

  const itemCount = items.length;

  return (
    <article
      className={`thermal-receipt thermal-${
        paperWidth === '58mm' ? '58' : '80'
      }`}
    >
      {/* ENCABEZADO */}
      <header className="tr-center">
        {company.seniatEnabled && (
          <div className="tr-bold">SENIAT</div>
        )}

        {company.rif && (
          <div>RIF: {company.rif}</div>
        )}

        <div className="tr-store">
          {company.name.trim().toLocaleUpperCase('es-VE')}
        </div>

        {company.address.filter(Boolean).map((line, index) => (
          <div key={index}>{line}</div>
        ))}

        {company.phone && (
          <div>Telf: {company.phone}</div>
        )}

        {company.taxpayerStatus && (
          <div>Contribuyente: {company.taxpayerStatus}</div>
        )}

        {company.contributorCode && (
          <div>Cod. Contrib.: {company.contributorCode}</div>
        )}
      </header>

      <div className="tr-rule" />

      {/* DATOS DE CAJA */}
      <div className="tr-row">
        <span>Est: {company.station || '01'}</span>
        <span>Vend: POS</span>
      </div>

      <div className="tr-row">
        <span>
          MX: {company.machineSerial || `CAJA-${sale.cashRegisterId || '01'}`}
        </span>
        <span>Caja: {sale.cashRegisterId || '01'}</span>
      </div>

      {/* CLIENTE */}
      <div className="tr-left tr-client">
        <div>CI/Rif: {sale.clientDocument || '*'}</div>

        <div>
          {(sale.clientName || 'PERSONAL').toLocaleUpperCase('es-VE')}
        </div>

        {sale.clientPhone && (
          <div>Tlf: {sale.clientPhone}</div>
        )}
      </div>

      <div className="tr-rule" />

      {/* DOCUMENTO */}
      <div className="tr-center tr-doc">
        {company.documentLabel}
      </div>

      <div className="tr-row">
        <span>{credit ? 'CREDITO' : 'CONTADO'}</span>
        <span>N° {documentNumber}</span>
      </div>

      <div className="tr-row">
        <span>FECHA: {date.date}</span>
        <span>HORA: {date.time}</span>
      </div>

      <div className="tr-rule" />

      {/* PRODUCTOS */}
      <section className="tr-items">
        {items.map((item, index) => {
          const quantity = safeNumber(item.quantity);
          const unitPrice = safeNumber(item.price);

          const baseLineUSD = quantity * unitPrice;

          // El IVA se incorpora una sola vez al importe
          // de los productos gravados.
          const lineTotalUSD = item.taxable
            ? baseLineUSD * (1 + ivaRate)
            : baseLineUSD;

          const lineTotalBs = lineTotalUSD * rate;

          const reference = item.barcode || `P${item.id}`;

          const quantityLabel =
            item.unitType === 'kg'
              ? `${quantity.toFixed(3)} KG`
              : `${quantity} X`;

          return (
            <div
              className="tr-item"
              key={`${item.id}-${index}`}
            >
              <div className="tr-item-ref">
                {reference}
                {item.taxable ? ' *' : ''}
              </div>

              <div className="tr-item-name">
                {String(item.name || 'PRODUCTO').toLocaleUpperCase('es-VE')}
              </div>

              <div className="tr-row">
                <span>
                  {quantityLabel} x ${moneyUsd(unitPrice)}
                </span>

                <span>
                  Bs {moneyBs(lineTotalBs)}
                </span>
              </div>
            </div>
          );
        })}
      </section>

      <div className="tr-rule" />

      {/* DESGLOSE DE TOTALES */}
      <div className="tr-row tr-bold">
        <span>SUBTOTAL</span>
        <span>${moneyUsd(subtotalUSD)}</span>
      </div>

      <div className="tr-row">
        <span>Subtotal Bs.</span>
        <span>Bs {moneyBs(subtotalBs)}</span>
      </div>

      <div className="tr-row">
        <span>BI G{(ivaRate * 100).toFixed(2).replace('.', ',')}%</span>
        <span>Bs {moneyBs(baseImponibleBs)}</span>
      </div>

      <div className="tr-row">
        <span>{taxLabel}</span>
        <span>Bs {moneyBs(ivaBs)}</span>
      </div>

      <div className="tr-rule" />

      {/* TOTAL */}
      <div className="tr-row tr-total">
        <span>TOTAL Bs.</span>
        <span>Bs {moneyBs(totalBs)}</span>
      </div>

      <div className="tr-row tr-bold">
        <span>TOTAL USD</span>
        <span>${moneyUsd(totalUSD)}</span>
      </div>

      <div className="tr-row">
        <span># PRODUCTOS: {itemCount}</span>
        <span>{sale.paymentMethod || 'Pago'}</span>
      </div>

      <div className="tr-rule" />

      {/* INFORMACIÓN DE PAGO Y TASA */}
      <footer className="tr-center tr-footer">
        <div>Según el Banco Central de Venezuela</div>
        <div>Tasa de cambio del {date.date}</div>

        <div>
          Bs. {moneyBs(rate)} por 1 Dólar
        </div>

        <div className="tr-bold">
          Monto de Fact. en Dólares:
        </div>

        <div className="tr-bold">
          ${moneyUsd(totalUSD)}
        </div>

        <div className="tr-serial">
          {company.machineSerial ||
            `POS-${String(sale.cashRegisterId || 1).padStart(2, '0')}`}
          {' · '}
          {documentNumber}
        </div>

        <div className="tr-thanks">
          {company.footerMessage}
        </div>

        <div className="tr-rule" />

        <div className="tr-center">
          (*) Artículos gravados con IVA
        </div>
      </footer>
    </article>
  );
}
