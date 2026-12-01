
import { NextResponse } from 'next/server';
import { runQuery } from '@/db/client';

export const dynamic = 'force-dynamic';

type PaymentMethod =
  | 'Efectivo USD'
  | 'Efectivo Bs'
  | 'Pago Móvil'
  | 'Zelle'
  | 'Binance Pay';

const ALLOWED_METHODS: PaymentMethod[] = [
  'Efectivo USD',
  'Efectivo Bs',
  'Pago Móvil',
  'Zelle',
  'Binance Pay'
];

async function sql(
  db: any,
  query: string,
  params: any[] = []
) {
  return params.length > 0
    ? await db.sql(query, ...params)
    : await db.sql(query);
}

function extractRows(result: any): any[] {
  if (Array.isArray(result)) return result;

  if (result?.rows && Array.isArray(result.rows)) {
    return result.rows;
  }

  return [];
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Crea las tablas necesarias para guardar los abonos.
 * No modifica las tablas de ventas ni de clientes.
 */
async function ensureCreditTables(db: any) {
  await sql(
    db,
    `
      CREATE TABLE IF NOT EXISTS credit_payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sale_id INTEGER NOT NULL,
        cash_register_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        method TEXT NOT NULL,
        currency TEXT NOT NULL,
        amount REAL NOT NULL DEFAULT 0,
        amount_usd REAL NOT NULL DEFAULT 0,
        exchange_rate REAL NOT NULL DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `
  );

  await sql(
    db,
    `
      CREATE TABLE IF NOT EXISTS credit_cash_movements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        credit_payment_id INTEGER NOT NULL,
        cash_register_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        method TEXT NOT NULL,
        currency TEXT NOT NULL,
        movement_type TEXT NOT NULL,
        amount REAL NOT NULL DEFAULT 0,
        amount_usd REAL NOT NULL DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `
  );
}

/**
 * GET /api/credits
 *
 * Consulta las ventas realizadas a Crédito / Fiado,
 * sus abonos y el saldo pendiente.
 */
export async function GET() {
  try {
    const credits = await runQuery(async (db) => {
      await ensureCreditTables(db);

      const salesResult = await sql(
        db,
        `
          SELECT
            s.id,
            s.customer_id,
            s.total_usd,
            s.total_ves,
            s.exchange_rate,
            s.payment_method,
            s.created_at,
            s.cash_register_id,
            s.status,
            c.name AS customer_name,
            c.rif_ci AS customer_document,
            c.phone AS customer_phone
          FROM sales s
          LEFT JOIN customers c
            ON c.id = s.customer_id
          WHERE s.payment_method = 'Crédito / Fiado'
            AND (s.status = 'completada' OR s.status IS NULL)
          ORDER BY s.id DESC
        `
      );

      const sales = extractRows(salesResult);

      if (sales.length === 0) {
        return [];
      }

      const saleIds = sales
        .map((sale: any) => Number(sale.id))
        .filter((id: number) => id > 0);

      const paymentsResult = await sql(
        db,
        `
          SELECT
            id,
            sale_id,
            cash_register_id,
            user_id,
            method,
            currency,
            amount,
            amount_usd,
            exchange_rate,
            created_at
          FROM credit_payments
          WHERE sale_id IN (${saleIds.map(() => '?').join(',')})
          ORDER BY id DESC
        `,
        saleIds
      );

      const payments = extractRows(paymentsResult);

      const paymentsBySale = new Map<number, any[]>();

      for (const payment of payments) {
        const saleId = Number(payment.sale_id);

        const current = paymentsBySale.get(saleId) || [];

        current.push(payment);

        paymentsBySale.set(saleId, current);
      }

      return sales.map((sale: any) => {
        const saleId = Number(sale.id);
        const totalUSD = Number(sale.total_usd) || 0;
        const exchangeRate = Number(sale.exchange_rate) || 0;

        const salePayments = paymentsBySale.get(saleId) || [];

        const paidUSD = salePayments.reduce(
          (sum: number, payment: any) =>
            sum + (Number(payment.amount_usd) || 0),
          0
        );

        const balanceUSD = Math.max(
          0,
          round2(totalUSD - paidUSD)
        );

        const totalBs = Number(sale.total_ves) ||
          round2(totalUSD * exchangeRate);

        const paidBs = exchangeRate > 0
          ? round2(paidUSD * exchangeRate)
          : 0;

        const balanceBs = exchangeRate > 0
          ? round2(balanceUSD * exchangeRate)
          : 0;

        return {
          id: saleId,
          saleId,
          clientName: sale.customer_name || 'Cliente sin nombre',
          clientDocument: sale.customer_document || '',
          clientPhone: sale.customer_phone || '',
          date: sale.created_at,
          exchangeRate,
          totalDebtUSD: round2(totalUSD),
          totalDebtBs: round2(totalBs),
          paidUSD: round2(paidUSD),
          paidBs,
          balanceUSD,
          balanceBs,
          status: balanceUSD <= 0.01 ? 'Pagado' : 'Pendiente',
          payments: salePayments.map((payment: any) => ({
            id: Number(payment.id),
            saleId: Number(payment.sale_id),
            cashRegisterId: Number(payment.cash_register_id),
            userId: Number(payment.user_id),
            method: payment.method,
            currency: payment.currency,
            amount: Number(payment.amount) || 0,
            amountUSD: Number(payment.amount_usd) || 0,
            exchangeRate: Number(payment.exchange_rate) || 0,
            date: payment.created_at
          }))
        };
      });
    });

    return NextResponse.json({
      success: true,
      credits
    });

  } catch (error: any) {
    console.error('ERROR GET /api/credits:', error);

    return NextResponse.json(
      {
        success: false,
        error: error?.message || 'Error consultando las cuentas por cobrar.'
      },
      { status: 500 }
    );
  }
}

/**
 * POST /api/credits
 *
 * Registra un abono a una venta a crédito.
 *
 * Requiere:
 * saleId
 * amount
 * method
 * exchangeRate
 * userId
 * cashRegisterId
 */
export async function POST(request: Request) {
  let insertedPaymentId: number | null = null;

  try {
    const body = await request.json();

    const {
      saleId,
      amount,
      method,
      exchangeRate,
      userId,
      cashRegisterId,
      currency
    } = body;

    const cleanSaleId = Number(saleId);
    const cleanAmount = Number(amount);
    const cleanUserId = Number(userId);
    const cleanRegisterId = Number(cashRegisterId);
    const cleanRate = Number(exchangeRate);
    const cleanMethod = String(method || '').trim() as PaymentMethod;

    // Validar venta.
    if (!Number.isInteger(cleanSaleId) || cleanSaleId <= 0) {
      return NextResponse.json(
        { success: false, error: 'La venta indicada no es válida.' },
        { status: 400 }
      );
    }

    // Validar usuario.
    if (!Number.isInteger(cleanUserId) || cleanUserId <= 0) {
      return NextResponse.json(
        { success: false, error: 'El usuario no es válido.' },
        { status: 400 }
      );
    }

    // Validar caja.
    if (!Number.isInteger(cleanRegisterId) || cleanRegisterId <= 0) {
      return NextResponse.json(
        { success: false, error: 'No se recibió una caja válida.' },
        { status: 400 }
      );
    }

    // Validar monto.
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      return NextResponse.json(
        { success: false, error: 'El monto del abono debe ser mayor que cero.' },
        { status: 400 }
      );
    }

    // Validar método.
    if (!ALLOWED_METHODS.includes(cleanMethod)) {
      return NextResponse.json(
        { success: false, error: 'El método de pago no está permitido.' },
        { status: 400 }
      );
    }

    const expectsVES =
      cleanMethod === 'Efectivo Bs' ||
      cleanMethod === 'Pago Móvil';

    const normalizedCurrency = expectsVES ? 'VES' : 'USD';

    if (
      currency !== undefined &&
      String(currency).toUpperCase() !== normalizedCurrency
    ) {
      return NextResponse.json(
        { success: false, error: 'La moneda no corresponde al método de pago.' },
        { status: 400 }
      );
    }

    if (expectsVES && (!Number.isFinite(cleanRate) || cleanRate <= 0)) {
      return NextResponse.json(
        { success: false, error: 'La tasa de cambio debe ser mayor que cero.' },
        { status: 400 }
      );
    }

    const amountUSD = expectsVES
      ? cleanAmount / cleanRate
      : cleanAmount;

    const normalizedAmountUSD = round2(amountUSD);

    if (!Number.isFinite(normalizedAmountUSD) || normalizedAmountUSD <= 0) {
      return NextResponse.json(
        { success: false, error: 'No se pudo calcular el equivalente del abono.' },
        { status: 400 }
      );
    }

    const result = await runQuery(async (db) => {
      await ensureCreditTables(db);

      // 1. Verificar que la caja esté abierta y pertenezca al usuario.
      const registerResult = await sql(
        db,
        `
          SELECT id, user_id, status, closing_date
          FROM cash_registers
          WHERE id = ?
          LIMIT 1
        `,
        [cleanRegisterId]
      );

      const registers = extractRows(registerResult);

      if (registers.length === 0) {
        throw new Error('La caja indicada no existe.');
      }

      const register = registers[0];

      if (
        String(register.status) !== 'open' ||
        (register.closing_date !== null &&
          register.closing_date !== undefined)
      ) {
        throw new Error('La caja no está abierta. Debes abrir una caja para registrar el abono.');
      }

      if (Number(register.user_id) !== cleanUserId) {
        throw new Error('La caja abierta no pertenece al usuario actual.');
      }

      // 2. Verificar que la venta exista y sea a crédito.
      const saleResult = await sql(
        db,
        `
          SELECT
            id,
            total_usd,
            total_ves,
            exchange_rate,
            payment_method,
            status
          FROM sales
          WHERE id = ?
          LIMIT 1
        `,
        [cleanSaleId]
      );

      const sales = extractRows(saleResult);

      if (sales.length === 0) {
        throw new Error('No se encontró la venta indicada.');
      }

      const sale = sales[0];

      if (String(sale.payment_method) !== 'Crédito / Fiado') {
        throw new Error('La venta seleccionada no es una cuenta a crédito.');
      }

      if (
        sale.status &&
        String(sale.status) !== 'completada'
      ) {
        throw new Error('La venta no está completada.');
      }

      // 3. Calcular el saldo actual directamente en la base de datos.
      const paidResult = await sql(
        db,
        `
          SELECT COALESCE(SUM(amount_usd), 0) AS paid_usd
          FROM credit_payments
          WHERE sale_id = ?
        `,
        [cleanSaleId]
      );

      const paidRows = extractRows(paidResult);

      const totalUSD = Number(sale.total_usd) || 0;
      const alreadyPaidUSD = Number(paidRows[0]?.paid_usd) || 0;

      const balanceUSD = Math.max(
        0,
        round2(totalUSD - alreadyPaidUSD)
      );

      if (balanceUSD <= 0.01) {
        throw new Error('Esta cuenta ya está pagada.');
      }

      if (normalizedAmountUSD > balanceUSD + 0.01) {
        throw new Error(
          `El abono supera el saldo pendiente de $${balanceUSD.toFixed(2)}.`
        );
      }

      // 4. Guardar el abono.
      const paymentResult = await sql(
        db,
        `
          INSERT INTO credit_payments (
            sale_id,
            cash_register_id,
            user_id,
            method,
            currency,
            amount,
            amount_usd,
            exchange_rate,
            created_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          RETURNING id
        `,
        [
          cleanSaleId,
          cleanRegisterId,
          cleanUserId,
          cleanMethod,
          normalizedCurrency,
          cleanAmount,
          normalizedAmountUSD,
          cleanRate || Number(sale.exchange_rate) || 0,
          new Date().toISOString()
        ]
      );

      const insertedRows = extractRows(paymentResult);

      if (insertedRows.length === 0 || !insertedRows[0].id) {
        throw new Error('No se pudo guardar el abono.');
      }

      const paymentId = Number(insertedRows[0].id);
      insertedPaymentId = paymentId;

      // 5. Guardar el movimiento independiente de caja.
      await sql(
        db,
        `
          INSERT INTO credit_cash_movements (
            credit_payment_id,
            cash_register_id,
            user_id,
            method,
            currency,
            movement_type,
            amount,
            amount_usd,
            created_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
          paymentId,
          cleanRegisterId,
          cleanUserId,
          cleanMethod,
          normalizedCurrency,
          'abono_credito',
          cleanAmount,
          normalizedAmountUSD,
          new Date().toISOString()
        ]
      );

      const newBalanceUSD = Math.max(
        0,
        round2(balanceUSD - normalizedAmountUSD)
      );

      const saleRate = Number(sale.exchange_rate) || cleanRate || 0;

      return {
        paymentId,
        saleId: cleanSaleId,
        cashRegisterId: cleanRegisterId,
        method: cleanMethod,
        currency: normalizedCurrency,
        amount: cleanAmount,
        amountUSD: normalizedAmountUSD,
        totalDebtUSD: round2(totalUSD),
        paidUSD: round2(alreadyPaidUSD + normalizedAmountUSD),
        balanceUSD: newBalanceUSD,
        balanceBs: saleRate > 0
          ? round2(newBalanceUSD * saleRate)
          : 0,
        status: newBalanceUSD <= 0.01 ? 'Pagado' : 'Pendiente'
      };
    });

    return NextResponse.json({
      success: true,
      message: result.status === 'Pagado'
        ? 'Cuenta cancelada completamente.'
        : 'Abono registrado exitosamente.',
      payment: result
    });

  } catch (error: any) {
    console.error('ERROR POST /api/credits:', error);

    // Si se guardó el abono pero falló el movimiento de caja,
    // intentar eliminar el abono incompleto.
    if (insertedPaymentId !== null) {
      try {
        await runQuery(async (db) => {
          await ensureCreditTables(db);

          await sql(
            db,
            `DELETE FROM credit_cash_movements WHERE credit_payment_id = ?`,
            [insertedPaymentId]
          );

          await sql(
            db,
            `DELETE FROM credit_payments WHERE id = ?`,
            [insertedPaymentId]
          );
        });
      } catch (rollbackError) {
        console.error('ERROR REVERTIENDO ABONO INCOMPLETO:', rollbackError);
      }
    }

    const message = error?.message || 'Error registrando el abono.';

    const status =
      message.includes('no existe') ||
      message.includes('No se encontró')
        ? 404
        : message.includes('supera') ||
          message.includes('ya está pagada') ||
          message.includes('no está abierta') ||
          message.includes('no pertenece') ||
          message.includes('no es una cuenta')
          ? 400
          : 500;

    return NextResponse.json(
      {
        success: false,
        error: message
      },
      { status }
    );
  }
}
