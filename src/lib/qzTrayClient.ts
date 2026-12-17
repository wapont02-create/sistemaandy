import type { PrintData } from 'qz-tray';
import JsBarcode from 'jsbarcode';

export type QzReceiptItem = {
  id: number;
  name: string;
  barcode?: string;
  price: number;
  quantity: number;
  taxable?: boolean;
  unitType?: 'unit' | 'kg';
};

export type QzReceiptSale = {
  id: number;
  date?: string;
  created_at?: string;
  items: QzReceiptItem[];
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

export type QzPriceLabel = {
  name: string;
  price: number;
  barcode?: string;
  unitType?: 'unit' | 'kg';
  currency: 'USD' | 'VES' | 'BOTH';
  exchangeRate: number;
};

const ESC = '\x1B';

function safeNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function getQzTray() {
  if (typeof window === 'undefined') {
    throw new Error('QZ Tray solo puede utilizarse desde el navegador.');
  }
  return import('qz-tray');
}

async function ensureQzConnection() {
  const qz = await getQzTray();
  if (!qz.websocket.isActive()) {
    // Sin firma digital, QZ Tray mostrará su aviso de seguridad al solicitar
    // operaciones privilegiadas. El usuario debe permitir la solicitud.
    await qz.websocket.connect({ retries: 2, delay: 1 });
  }
  return qz;
}

function makeRawConfig(qz: Awaited<ReturnType<typeof getQzTray>>, printerName: string, jobName: string) {
  if (!printerName.trim()) throw new Error('Selecciona una impresora.');
  return qz.configs.create(printerName, {
    forceRaw: true,
    encoding: 'CP437',
    jobName,
  });
}

export async function findLocalPrinters(): Promise<string[]> {
  const qz = await ensureQzConnection();
  const result = await qz.printers.find();
  if (Array.isArray(result)) return result;
  return result ? [result] : [];
}

async function sendCanvasToPrinter(
  printerName: string,
  canvas: HTMLCanvasElement,
  jobName: string,
): Promise<void> {
  const qz = await ensureQzConnection();
  const config = makeRawConfig(qz, printerName, jobName);
  const base64 = canvas.toDataURL('image/png').split(',')[1];
  const data: PrintData[] = [
    {
      type: 'raw',
      format: 'image',
      flavor: 'base64',
      data: base64,
      options: { language: 'ESCPOS', dotDensity: 'double' },
    } as PrintData,
  ];
  await qz.print(config, data);
}

function makeCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo preparar la imagen para imprimir.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'top';
  return { canvas, ctx };
}

function wrapText(ctx: CanvasRenderingContext2D, value: string, maxWidth: number): string[] {
  const words = String(value || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function formatUsd(value: number): string {
  return safeNumber(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatBs(value: number): string {
  return safeNumber(value).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function drawReceipt(sale: QzReceiptSale, paperWidth: '58mm' | '80mm'): HTMLCanvasElement {
  const width = paperWidth === '58mm' ? 384 : 576;
  const margin = paperWidth === '58mm' ? 12 : 18;
  const contentWidth = width - margin * 2;
  const items = Array.isArray(sale.items) ? sale.items : [];
  const source = makeCanvas(width, Math.max(5000, items.length * 130 + 1800));
  const ctx = source.ctx;
  let y = 12;

  // Aumenta solo la tipografía del ticket. Se conserva el ancho físico
  // de 384 puntos imprimibles de una térmica de 58 mm y no se alteran etiquetas.
  const receiptTextScale = 1.35;

  const text = (value: string, options: { size?: number; bold?: boolean; align?: CanvasTextAlign; gap?: number } = {}) => {
    const size = Math.round((options.size || 18) * receiptTextScale);
    ctx.font = `${options.bold ? 'bold ' : ''}${size}px Arial, sans-serif`;
    ctx.textAlign = options.align || 'left';
    const lines = wrapText(ctx, value, contentWidth);
    for (const line of lines) {
      const x = options.align === 'center' ? width / 2 : options.align === 'right' ? width - margin : margin;
      ctx.fillText(line, x, y);
      y += Math.ceil(size * 1.25);
    }
    y += options.gap ?? 2;
  };

  const divider = () => {
    y += 3;
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(margin, y);
    ctx.lineTo(width - margin, y);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    y += 8;
  };

  const row = (left: string, right: string, bold = false, baseSize = 16) => {
    const size = Math.round(baseSize * receiptTextScale);
    ctx.font = `${bold ? 'bold ' : ''}${size}px Arial, sans-serif`;
    ctx.textAlign = 'left';
    const rightWidth = ctx.measureText(right).width;
    const leftMax = Math.max(30, contentWidth - rightWidth - 8);
    const leftLines = wrapText(ctx, left, leftMax);
    const lineHeight = Math.ceil(size * 1.25);
    leftLines.forEach((line, index) => {
      ctx.textAlign = 'left';
      ctx.fillText(line, margin, y + index * lineHeight);
      if (index === 0) {
        ctx.textAlign = 'right';
        ctx.fillText(right, width - margin, y);
      }
    });
    y += Math.max(1, leftLines.length) * lineHeight + 2;
  };

  const dateValue = sale.created_at || sale.date;
  const parsedDate = dateValue ? new Date(dateValue) : new Date();
  const date = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const dateText = date.toLocaleDateString('es-VE');
  const timeText = date.toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit', hour12: false });
  const rate = safeNumber(sale.exchangeRate);
  const ivaRate = 0.16;
  const baseTaxable = items.reduce((sum, item) => item.taxable ? sum + safeNumber(item.price) * safeNumber(item.quantity) : sum, 0);
  const credit = String(sale.paymentMethod || '').toLowerCase().includes('crédito') || String(sale.paymentMethod || '').toLowerCase().includes('credito');

  text('POS ENTERPRISE', { size: 25, bold: true, align: 'center', gap: 1 });
  text('COMPROBANTE DE VENTA', { size: 18, bold: true, align: 'center' });
  divider();
  row(`Est: 01   Vend: POS`, `Caja: ${sale.cashRegisterId || '01'}`);
  row(`N° ${String(sale.id).padStart(8, '0')}`, credit ? 'CREDITO' : 'CONTADO', true);
  row(`FECHA: ${dateText}`, `HORA: ${timeText}`);
  text(`CI/RIF: ${sale.clientDocument || '*'}`, { size: 16 });
  text(String(sale.clientName || 'PERSONAL').toLocaleUpperCase('es-VE'), { size: 16, bold: true });
  if (sale.clientPhone) text(`Tlf: ${sale.clientPhone}`, { size: 15 });
  divider();

  for (const item of items) {
    const quantity = safeNumber(item.quantity);
    const price = safeNumber(item.price);
    const lineUsd = quantity * price * (item.taxable ? 1 + ivaRate : 1);
    const lineBs = lineUsd * rate;
    text(item.barcode || `P${item.id}`, { size: 13, gap: 0 });
    text(String(item.name || 'PRODUCTO').toLocaleUpperCase('es-VE'), { size: 17, bold: true, gap: 0 });
    const qty = item.unitType === 'kg' ? `${quantity.toFixed(3)} KG` : `${quantity} X`;
    row(`${qty} x $${formatUsd(price)}`, `Bs ${formatBs(lineBs)}`, false, 15);
    y += 2;
  }

  divider();
  row('SUBTOTAL USD', `$${formatUsd(sale.subtotalUSD)}`, true, 17);
  row('Subtotal Bs.', `Bs ${formatBs(safeNumber(sale.subtotalUSD) * rate)}`, false, 15);
  row(`BI G${(ivaRate * 100).toFixed(2).replace('.', ',')}%`, `Bs ${formatBs(baseTaxable * rate)}`, false, 15);
  row(`IVA G${(ivaRate * 100).toFixed(2).replace('.', ',')}%`, `Bs ${formatBs(safeNumber(sale.ivaUSD) * rate)}`, false, 15);
  divider();
  row('TOTAL Bs.', `Bs ${formatBs(sale.totalBs)}`, true, 21);
  row('TOTAL USD', `$${formatUsd(sale.totalUSD)}`, true, 19);
  row(`# PRODUCTOS: ${items.length}`, sale.paymentMethod || 'Pago', false, 14);
  divider();
  text('Según el Banco Central de Venezuela', { size: 14, align: 'center' });
  text(`Tasa de cambio del ${dateText}`, { size: 14, align: 'center' });
  text(`Bs. ${formatBs(rate)} por 1 Dólar`, { size: 15, align: 'center' });
  text('Monto de Fact. en Dólares:', { size: 15, bold: true, align: 'center' });
  text(`$${formatUsd(sale.totalUSD)}`, { size: 20, bold: true, align: 'center' });
  text(`POS-${String(sale.cashRegisterId || 1).padStart(2, '0')} · ${String(sale.id).padStart(8, '0')}`, { size: 13, align: 'center' });
  text('¡Gracias por su compra!', { size: 17, bold: true, align: 'center' });
  divider();
  text('(*) Artículos gravados con IVA', { size: 13, align: 'center' });

  const height = Math.max(160, y + 10);
  const output = document.createElement('canvas');
  output.width = width;
  output.height = height;
  const outputCtx = output.getContext('2d');
  if (!outputCtx) throw new Error('No se pudo preparar el comprobante.');
  outputCtx.fillStyle = '#ffffff';
  outputCtx.fillRect(0, 0, width, height);
  // Copiar solo el área realmente dibujada. No escalar el canvas temporal de 5000px,
  // porque eso comprime verticalmente todo el ticket y distorsiona las letras.
  outputCtx.drawImage(source.canvas, 0, 0, width, height, 0, 0, width, height);
  return output;
}

async function drawLabel(label: QzPriceLabel): Promise<HTMLCanvasElement> {
  // Se conserva el formato físico de 58 mm x 35 mm.
  // Solo se mejora la jerarquía visual y el tamaño de los elementos.
  const width = 384;
  const height = 280;
  const { canvas, ctx } = makeCanvas(width, height);
  const margin = 14;
  const contentWidth = width - margin * 2;
  const unit = label.unitType === 'kg' ? ' / kg' : '';
  const name = String(label.name || 'PRODUCTO').toLocaleUpperCase('es-VE');

  // Nombre del producto: más grande y con mejor separación.
  ctx.textAlign = 'center';
  ctx.fillStyle = '#000000';
  ctx.font = 'bold 26px Arial, sans-serif';
  const nameLines = wrapText(ctx, name, contentWidth).slice(0, 2);
  let y = 8;

  for (const line of nameLines) {
    ctx.fillText(line, width / 2, y);
    y += 29;
  }

  // Separador para dar una estructura más limpia a la etiqueta.
  y += 2;
  ctx.fillRect(margin + 18, y, contentWidth - 36, 2);
  y += 8;

  // Precio principal con mayor presencia.
  if (label.currency !== 'VES') {
    ctx.font = 'bold 56px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`$${formatUsd(label.price)}${unit}`, width / 2, y);
    y += 61;
  }

  // Precio en bolívares, también más legible.
  if (label.currency !== 'USD') {
    ctx.font = 'bold 39px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Bs. ${formatBs(label.price * safeNumber(label.exchangeRate))}${unit}`, width / 2, y);
    y += 45;
  }

  // Código de barras más alto, manteniendo el ancho disponible.
  if (label.barcode) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

    try {
      JsBarcode(svg, label.barcode, {
        format: 'CODE128',
        displayValue: false,
        margin: 0,
        width: 1.7,
        height: 48,
        lineColor: '#000000',
        background: '#ffffff',
      });

      const svgText = new XMLSerializer().serializeToString(svg);
      const blobUrl = URL.createObjectURL(
        new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }),
      );

      try {
        const image = new Image();

        await new Promise<void>((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = () => reject(new Error('No se pudo generar el código de barras.'));
          image.src = blobUrl;
        });

        const barcodeWidth = Math.min(width - 48, image.width);
        const barcodeHeight = Math.min(48, image.height);
        const barcodeY = Math.min(Math.max(y + 1, height - 76), height - 72);

        ctx.drawImage(
          image,
          (width - barcodeWidth) / 2,
          barcodeY,
          barcodeWidth,
          barcodeHeight,
        );
      } finally {
        URL.revokeObjectURL(blobUrl);
      }
    } catch (error) {
      console.warn(`No se pudo representar el código de barras ${label.barcode}:`, error);
    }

    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label.barcode, width / 2, height - 25);
  }

  // Identificación del sistema en el borde inferior.
  ctx.font = 'bold 12px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('POS ENTERPRISE', width / 2, height - 11);

  return canvas;
}

export async function printThermalReceipt(
  printerName: string,
  sale: QzReceiptSale,
  paperWidth: '58mm' | '80mm',
): Promise<void> {
  const canvas = drawReceipt(sale, paperWidth);
  await sendCanvasToPrinter(printerName, canvas, `POS Enterprise - Ticket ${sale.id}`);
}

export async function printPriceLabels(
  printerName: string,
  labels: QzPriceLabel[],
): Promise<void> {
  if (!labels.length) throw new Error('Selecciona al menos una etiqueta.');

  const qz = await ensureQzConnection();
  const config = makeRawConfig(qz, printerName, `POS Enterprise - ${labels.length} etiquetas`);
  const data: PrintData[] = [];
  for (const label of labels) {
    const canvas = await drawLabel(label);
    const base64 = canvas.toDataURL('image/png').split(',')[1];
    data.push({
      type: 'raw',
      format: 'image',
      flavor: 'base64',
      data: base64,
      options: { language: 'ESCPOS', dotDensity: 'double' },
    } as PrintData);
  }
  await qz.print(config, data);
}

export async function printQzConnectionTest(printerName: string): Promise<void> {
  if (!printerName.trim()) throw new Error('Selecciona una impresora.');
  const qz = await ensureQzConnection();
  const config = makeRawConfig(qz, printerName, 'POS Enterprise - prueba de impresora');
  const data: PrintData[] = [
    {
      type: 'raw',
      format: 'command',
      flavor: 'plain',
      data: `${ESC}@${ESC}a\x01${ESC}E\x01POS ENTERPRISE\n${ESC}E\x00PRUEBA QZ TRAY\nUSB - IMPRESION DIRECTA\n`,
    },
  ];
  await qz.print(config, data);
}
