
import { NextResponse } from 'next/server';
import { runQuery } from '../../../db/client';

/**
 * ============================================================
 * UTILIDADES
 * ============================================================
 */

function getRows(result: any): any[] {
  if (Array.isArray(result)) {
    return result;
  }

  if (result?.rows && Array.isArray(result.rows)) {
    return result.rows;
  }

  return [];
}

function roundMoney(value: number): number {
  return Number((Number(value) || 0).toFixed(2));
}

function normalizeMethod(value: any): string {
  return String(value || '').trim();
}

function normalizeCurrency(value: any): string {
  return String(value || '').trim().toUpperCase();
}

/**
 * ============================================================
 * MÉTODOS DE PAGO
 * ============================================================
 */

const CASH_USD_METHODS = [
  'Efectivo USD'
];

const CASH_VES_METHODS = [
  'Efectivo Bs'
];

const ELECTRONIC_METHODS = [
  'Pago Móvil',
  'Zelle',
  'Binance Pay',
  'Tarjetas de débito',
  'Tarjetas de crédito'
];

const CREDIT_METHODS = [
  'Crédito / Fiado'
];

/**
 * ============================================================
 * CREAR TABLA DE MOVIMIENTOS MANUALES
 * ============================================================
 */

async function ensureCashRegisterMovementsTable(db: any) {
  await db.sql(`
    CREATE TABLE IF NOT EXISTS cash_register_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cash_register_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      movement_type TEXT NOT NULL,
      currency TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      reason TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.sql(`
    CREATE INDEX IF NOT EXISTS idx_cash_register_movements_register
    ON cash_register_movements(cash_register_id)
  `);
}

/**
 * ============================================================
 * ASEGURAR TABLAS DE PAGOS
 * ============================================================
 */

async function ensureCashPaymentTables(db: any) {
  await db.sql(`
    CREATE TABLE IF NOT EXISTS sale_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL,
      method TEXT NOT NULL,
      currency TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      amount_usd REAL NOT NULL DEFAULT 0,
      exchange_rate REAL NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.sql(`
    CREATE TABLE IF NOT EXISTS sale_cash_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL,
      currency TEXT NOT NULL,
      movement_type TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await ensureCashRegisterMovementsTable(db);
}

/**
 * ============================================================
 * CONSTRUIR REPORTE DE CIERRE
 * ============================================================
 */

async function buildCashReport(
  db: any,
  register: any,
  countedUSD: number,
  countedBs: number
) {
  await ensureCashPaymentTables(db);

  // ==========================================================
  // CONSULTAR VENTAS
  // ==========================================================

  const salesResult = await db.sql(`
    SELECT
      id,
      total_usd,
      total_ves,
      exchange_rate,
      payment_method,
      created_at
    FROM sales
    WHERE cash_register_id = ?
      AND (status = 'completada' OR status IS NULL)
    ORDER BY id ASC
  `, Number(register.id));

  const sales = getRows(salesResult);

  const saleIds = sales
    .map((sale: any) => Number(sale.id))
    .filter((id: number) => Number.isInteger(id) && id > 0);

  const paymentRows: any[] = [];

  // ==========================================================
  // CONSULTAR PAGOS DE LAS VENTAS
  // ==========================================================

  if (saleIds.length > 0) {
    const paymentsResult = await db.sql(`
      SELECT
        sale_id,
        method,
        currency,
        amount,
        amount_usd,
        exchange_rate
      FROM sale_payments
      WHERE sale_id IN (${saleIds.map(() => '?').join(',')})
      ORDER BY id ASC
    `, ...saleIds);

    paymentRows.push(...getRows(paymentsResult));
  }

  // ==========================================================
  // AGRUPAR PAGOS POR VENTA
  // ==========================================================

  const paymentsBySale = new Map<number, any[]>();

  for (const payment of paymentRows) {
    const id = Number(payment.sale_id);

    paymentsBySale.set(
      id,
      [
        ...(paymentsBySale.get(id) || []),
        payment
      ]
    );
  }

  // ==========================================================
  // CALCULAR VUELTOS DE VENTAS
  // ==========================================================

  let cashOutflowUSD = 0;
  let cashOutflowBs = 0;

  if (saleIds.length > 0) {
    const movementsResult = await db.sql(`
      SELECT
        currency,
        movement_type,
        amount
      FROM sale_cash_movements
      WHERE sale_id IN (${saleIds.map(() => '?').join(',')})
    `, ...saleIds);

    for (const movement of getRows(movementsResult)) {
      const movementCurrency = normalizeCurrency(
        movement.currency
      );

      const movementType = String(
        movement.movement_type || ''
      ).trim().toLowerCase();

      const movementAmount =
        Number(movement.amount) || 0;

      if (movementType !== 'vuelto') {
        continue;
      }

      if (movementCurrency === 'USD') {
        cashOutflowUSD += movementAmount;
      }

      if (movementCurrency === 'VES') {
        cashOutflowBs += movementAmount;
      }
    }
  }

  // ==========================================================
  // CONSULTAR MOVIMIENTOS MANUALES
  // ==========================================================

  const manualMovementsResult = await db.sql(`
    SELECT
      id,
      cash_register_id,
      user_id,
      movement_type,
      currency,
      amount,
      reason,
      created_at
    FROM cash_register_movements
    WHERE cash_register_id = ?
    ORDER BY id ASC
  `, Number(register.id));

  const manualMovements = getRows(manualMovementsResult);

  let manualEntriesUSD = 0;
  let manualEntriesVES = 0;
  let manualExitsUSD = 0;
  let manualExitsVES = 0;

  for (const movement of manualMovements) {
    const amount = Number(movement.amount) || 0;
    const currency = normalizeCurrency(movement.currency);
    const type = String(
      movement.movement_type || ''
    ).trim().toLowerCase();

    if (type === 'entrada' && currency === 'USD') {
      manualEntriesUSD += amount;
    } else if (type === 'entrada' && currency === 'VES') {
      manualEntriesVES += amount;
    } else if (type === 'salida' && currency === 'USD') {
      manualExitsUSD += amount;
    } else if (type === 'salida' && currency === 'VES') {
      manualExitsVES += amount;
    }
  }

  // ==========================================================
  // VARIABLES DEL REPORTE
  // ==========================================================

  const methods = new Map<
    string,
    {
      method: string;
      amountUSD: number;
      amountVES: number;
      totalUSD: number;
      transactions: number;
    }
  >();

  let cashSalesUSD = 0;
  let cashSalesVES = 0;

  let electronicTotalUSD = 0;
  let creditTotalUSD = 0;

  let totalSalesUSD = 0;
  let totalSalesVES = 0;

  // ==========================================================
  // AGREGAR PAGO AL REPORTE
  // ==========================================================

  const addPayment = (
    methodValue: string,
    currencyValue: string,
    amountValue: number,
    amountUSDValue: number
  ) => {
    const method = normalizeMethod(methodValue);
    const currency = normalizeCurrency(currencyValue);

    const amount = Number(amountValue) || 0;
    const amountUSD = Number(amountUSDValue) || 0;

    if (
      !Number.isFinite(amount) ||
      !Number.isFinite(amountUSD) ||
      amount <= 0
    ) {
      return;
    }

    const key = method || 'Sin método';

    const item = methods.get(key) || {
      method: key,
      amountUSD: 0,
      amountVES: 0,
      totalUSD: 0,
      transactions: 0
    };

    if (currency === 'VES') {
      item.amountVES += amount;
    } else {
      item.amountUSD += amount;
    }

    item.totalUSD += amountUSD;
    item.transactions += 1;

    methods.set(key, item);

    // --------------------------------------------------------
    // EFECTIVO FÍSICO EN USD
    // --------------------------------------------------------

    if (
      CASH_USD_METHODS.includes(method) &&
      currency === 'USD'
    ) {
      cashSalesUSD += amount;
    }

    // --------------------------------------------------------
    // EFECTIVO FÍSICO EN BOLÍVARES
    // --------------------------------------------------------

    if (
      CASH_VES_METHODS.includes(method) &&
      currency === 'VES'
    ) {
      cashSalesVES += amount;
    }

    // --------------------------------------------------------
    // PAGOS ELECTRÓNICOS
    //
    // Incluye:
    // - Pago Móvil
    // - Zelle
    // - Binance Pay
    // - Tarjetas de débito
    // - Tarjetas de crédito
    //
    // IMPORTANTE:
    // Estos pagos NO aumentan el efectivo físico esperado.
    // --------------------------------------------------------

    if (ELECTRONIC_METHODS.includes(method)) {
      electronicTotalUSD += amountUSD;
    }

    // --------------------------------------------------------
    // CRÉDITOS / FIADOS
    // --------------------------------------------------------

    if (CREDIT_METHODS.includes(method)) {
      creditTotalUSD += amountUSD;
    }
  };

  // ==========================================================
  // PROCESAR VENTAS
  // ==========================================================

  for (const sale of sales) {
    const saleUSD = Number(sale.total_usd) || 0;
    const saleVES = Number(sale.total_ves) || 0;

    totalSalesUSD += saleUSD;
    totalSalesVES += saleVES;

    const details =
      paymentsBySale.get(Number(sale.id)) || [];

    // --------------------------------------------------------
    // VENTAS CON DETALLE DE PAGOS
    // --------------------------------------------------------

    if (details.length > 0) {
      for (const payment of details) {
        addPayment(
          String(payment.method || ''),
          String(payment.currency || 'USD'),
          Number(payment.amount) || 0,
          Number(payment.amount_usd) || 0
        );
      }

      continue;
    }

    // --------------------------------------------------------
    // COMPATIBILIDAD CON VENTAS ANTERIORES
    // SIN REGISTROS EN sale_payments
    // --------------------------------------------------------

    const method = normalizeMethod(sale.payment_method);
    const rate = Number(sale.exchange_rate) || 0;

    // Métodos registrados en bolívares.

    if (
      method === 'Efectivo Bs' ||
      method === 'Pago Móvil' ||
      method === 'Tarjetas de débito' ||
      method === 'Tarjetas de crédito'
    ) {
      const amount =
        saleVES ||
        (rate > 0 ? saleUSD * rate : 0);

      const amountUSD =
        saleUSD ||
        (rate > 0 ? amount / rate : 0);

      addPayment(
        method,
        'VES',
        amount,
        amountUSD
      );

      continue;
    }

    // Métodos registrados en dólares.

    if (
      method === 'Efectivo USD' ||
      method === 'Zelle' ||
      method === 'Binance Pay' ||
      method === 'Crédito / Fiado'
    ) {
      addPayment(
        method,
        'USD',
        saleUSD,
        saleUSD
      );

      continue;
    }

    // Compatibilidad con cualquier método anterior.

    if (method) {
      addPayment(
        method,
        'USD',
        saleUSD,
        saleUSD
      );
    }
  }

  // ==========================================================
  // CALCULAR EFECTIVO ESPERADO
  // ==========================================================

  const openingUSD =
    Number(register.opening_usd) || 0;

  const openingBs =
    Number(register.opening_ves) || 0;

  // ----------------------------------------------------------
  // EFECTIVO USD
  //
  // Fondo inicial
  // + ventas en efectivo USD
  // + entradas manuales
  // - salidas manuales
  // - vueltos USD
  //
  // Los pagos electrónicos no intervienen.
  // ----------------------------------------------------------

  const expectedUSD =
    openingUSD +
    cashSalesUSD +
    manualEntriesUSD -
    manualExitsUSD -
    cashOutflowUSD;

  // ----------------------------------------------------------
  // EFECTIVO BOLÍVARES
  //
  // Fondo inicial
  // + ventas en efectivo Bs
  // + entradas manuales
  // - salidas manuales
  // - vueltos Bs
  //
  // Tarjetas y otros pagos electrónicos no intervienen.
  // ----------------------------------------------------------

  const expectedBs =
    openingBs +
    cashSalesVES +
    manualEntriesVES -
    manualExitsVES -
    cashOutflowBs;

  // ==========================================================
  // FORMATEAR DESGLOSE DE PAGOS
  // ==========================================================

  const paymentBreakdown = Array
    .from(methods.values())
    .map(item => ({
      ...item,
      amountUSD: roundMoney(item.amountUSD),
      amountVES: roundMoney(item.amountVES),
      totalUSD: roundMoney(item.totalUSD)
    }));

  // ==========================================================
  // DEVOLVER REPORTE
  // ==========================================================

  return {
    registerId: Number(register.id),
    userId: Number(register.user_id),

    userName: register.user_name || '',
    userEmail: register.user_email || '',

    openingDate: register.opening_date,
    closingDate: new Date().toISOString(),

    openingUSD: roundMoney(openingUSD),
    openingBs: roundMoney(openingBs),

    salesCount: sales.length,

    totalSalesUSD: roundMoney(totalSalesUSD),
    totalSalesVES: roundMoney(totalSalesVES),

    // Efectivo físico recibido.

    cashSalesUSD: roundMoney(cashSalesUSD),
    cashSalesBs: roundMoney(cashSalesVES),

    // Vueltos entregados.

    cashOutflowUSD: roundMoney(cashOutflowUSD),
    cashOutflowBs: roundMoney(cashOutflowBs),

    // Entradas manuales.

    manualEntriesUSD: roundMoney(manualEntriesUSD),
    manualEntriesVES: roundMoney(manualEntriesVES),

    // Salidas manuales.

    manualExitsUSD: roundMoney(manualExitsUSD),
    manualExitsVES: roundMoney(manualExitsVES),

    manualMovements,

    // Pagos que no son efectivo físico.

    electronicTotalUSD: roundMoney(electronicTotalUSD),

    creditTotalUSD: roundMoney(creditTotalUSD),

    // Efectivo esperado.

    expectedUSD: roundMoney(expectedUSD),
    expectedBs: roundMoney(expectedBs),

    // Efectivo contado por el cajero.

    countedUSD: roundMoney(countedUSD),
    countedBs: roundMoney(countedBs),

    // Diferencias.

    differenceUSD: roundMoney(countedUSD - expectedUSD),
    differenceBs: roundMoney(countedBs - expectedBs),

    // Desglose por método de pago.

    paymentBreakdown
  };
}

/**
 * ============================================================
 * GET /api/cash
 * ============================================================
 */

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);

    const userIdParam =
      url.searchParams.get('userId');

    let userId: number | null = null;

    if (userIdParam !== null) {
      const parsedUserId = Number(userIdParam);

      if (
        !Number.isInteger(parsedUserId) ||
        parsedUserId <= 0
      ) {
        return NextResponse.json(
          {
            success: false,
            error: 'userId inválido.'
          },
          { status: 400 }
        );
      }

      userId = parsedUserId;
    }

    const result = await runQuery(async (db) => {
      if (userId !== null) {
        return await db.sql(
          `
          SELECT
            cr.id,
            cr.user_id,
            cr.opening_date,
            cr.closing_date,
            cr.opening_usd,
            cr.opening_ves,
            cr.closing_usd,
            cr.closing_ves,
            cr.status,
            u.name AS user_name,
            u.email AS user_email
          FROM cash_registers cr
          LEFT JOIN users u
            ON u.id = cr.user_id
          WHERE cr.user_id = ?
            AND cr.status = 'open'
            AND cr.closing_date IS NULL
          ORDER BY cr.id DESC
          LIMIT 1;
          `,
          userId
        );
      }

      return await db.sql(`
        SELECT
          cr.id,
          cr.user_id,
          cr.opening_date,
          cr.closing_date,
          cr.opening_usd,
          cr.opening_ves,
          cr.closing_usd,
          cr.closing_ves,
          cr.status,
          u.name AS user_name,
          u.email AS user_email
        FROM cash_registers cr
        LEFT JOIN users u
          ON u.id = cr.user_id
        WHERE cr.status = 'open'
          AND cr.closing_date IS NULL
        ORDER BY cr.id DESC
        LIMIT 1;
      `);
    });

    const rows = getRows(result);

    const openRegister =
      rows.length > 0
        ? rows[0]
        : null;

    let manualMovements: any[] = [];

    if (openRegister) {
      manualMovements = await runQuery(async (db) => {
        await ensureCashRegisterMovementsTable(db);

        const movementsResult = await db.sql(`
          SELECT
            id,
            cash_register_id,
            user_id,
            movement_type,
            currency,
            amount,
            reason,
            created_at
          FROM cash_register_movements
          WHERE cash_register_id = ?
          ORDER BY id DESC
          LIMIT 100
        `, Number(openRegister.id));

        return getRows(movementsResult);
      });
    }

    return NextResponse.json({
      success: true,
      isOpen: !!openRegister,
      register: openRegister,
      rows,
      manualMovements
    });

  } catch (error: any) {
    console.error('====================================');
    console.error('ERROR GET /api/cash');
    console.error(error);
    console.error('====================================');

    return NextResponse.json(
      {
        success: false,
        error:
          error?.message ||
          'Error consultando las cajas.'
      },
      { status: 500 }
    );
  }
}

/**
 * ============================================================
 * POST /api/cash
 * ============================================================
 *
 * ACCIONES:
 *
 * open     = Abrir caja
 * close    = Cerrar caja
 * movement = Entrada o salida manual
 *
 * ============================================================
 */

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const {
      action,
      openingUSD,
      openingBs,
      countedUSD,
      countedBs,
      userId,
      registerId,
      movementType,
      currency,
      amount,
      reason
    } = body;

    // ========================================================
    // VALIDAR USER ID
    // ========================================================

    const cleanUserId = Number(userId);

    if (
      !Number.isInteger(cleanUserId) ||
      cleanUserId <= 0
    ) {
      return NextResponse.json(
        {
          success: false,
          error: 'userId es obligatorio y debe ser válido.'
        },
        { status: 400 }
      );
    }

    // ========================================================
    // VERIFICAR QUE EL USUARIO EXISTE
    // ========================================================

    const userResult = await runQuery(async (db) => {
      return await db.sql(
        `
        SELECT
          id,
          name,
          email
        FROM users
        WHERE id = ?
        LIMIT 1;
        `,
        cleanUserId
      );
    });

    const userRows = getRows(userResult);

    if (userRows.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'El usuario indicado no existe.'
        },
        { status: 404 }
      );
    }

    // ========================================================
    // REGISTRAR ENTRADA O SALIDA MANUAL
    // ========================================================

    if (action === 'movement') {
      const cleanRegisterId = Number(registerId);

      const cleanMovementType =
        String(movementType || '')
          .trim()
          .toLowerCase();

      const cleanCurrency =
        normalizeCurrency(currency);

      const cleanAmount = Number(amount);

      const cleanReason =
        String(reason || '').trim();

      if (
        !Number.isInteger(cleanRegisterId) ||
        cleanRegisterId <= 0
      ) {
        return NextResponse.json(
          {
            success: false,
            error: 'ID de caja inválido.'
          },
          { status: 400 }
        );
      }

      if (
        !['entrada', 'salida'].includes(cleanMovementType)
      ) {
        return NextResponse.json(
          {
            success: false,
            error: 'Tipo de movimiento inválido.'
          },
          { status: 400 }
        );
      }

      if (
        !['USD', 'VES'].includes(cleanCurrency)
      ) {
        return NextResponse.json(
          {
            success: false,
            error: 'Moneda inválida.'
          },
          { status: 400 }
        );
      }

      if (
        !Number.isFinite(cleanAmount) ||
        cleanAmount <= 0
      ) {
        return NextResponse.json(
          {
            success: false,
            error: 'El monto debe ser mayor que cero.'
          },
          { status: 400 }
        );
      }

      if (
        !cleanReason ||
        cleanReason.length > 250
      ) {
        return NextResponse.json(
          {
            success: false,
            error: 'Indique un motivo de hasta 250 caracteres.'
          },
          { status: 400 }
        );
      }

      const movementResult = await runQuery(async (db) => {
        const openRegisterResult = await db.sql(
          `
          SELECT
            id,
            user_id,
            status
          FROM cash_registers
          WHERE id = ?
            AND user_id = ?
            AND status = 'open'
            AND closing_date IS NULL
          LIMIT 1
          `,
          cleanRegisterId,
          cleanUserId
        );

        const openRows = getRows(openRegisterResult);

        if (openRows.length === 0) {
          return {
            invalidRegister: true
          };
        }

        await ensureCashRegisterMovementsTable(db);

        await db.sql(
          `
          INSERT INTO cash_register_movements (
            cash_register_id,
            user_id,
            movement_type,
            currency,
            amount,
            reason,
            created_at
          )
          VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
          `,
          cleanRegisterId,
          cleanUserId,
          cleanMovementType,
          cleanCurrency,
          cleanAmount,
          cleanReason
        );

        const insertedResult = await db.sql(
          `
          SELECT
            id,
            cash_register_id,
            user_id,
            movement_type,
            currency,
            amount,
            reason,
            created_at
          FROM cash_register_movements
          WHERE cash_register_id = ?
          ORDER BY id DESC
          LIMIT 1
          `,
          cleanRegisterId
        );

        return {
          movement: getRows(insertedResult)[0] || null
        };
      });

      if ((movementResult as any).invalidRegister) {
        return NextResponse.json(
          {
            success: false,
            error: 'La caja no está abierta o no pertenece al usuario.'
          },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        message:
          cleanMovementType === 'entrada'
            ? 'Entrada de efectivo registrada.'
            : 'Salida de efectivo registrada.',
        movement: (movementResult as any).movement
      });
    }

    // ========================================================
    // ABRIR CAJA
    // ========================================================

    if (action === 'open') {
      const usd = Number(openingUSD) || 0;
      const ves = Number(openingBs) || 0;

      if (
        !Number.isFinite(usd) ||
        !Number.isFinite(ves) ||
        usd < 0 ||
        ves < 0
      ) {
        return NextResponse.json(
          {
            success: false,
            error: 'Los montos de apertura no pueden ser negativos ni inválidos.'
          },
          { status: 400 }
        );
      }

      const existingResult = await runQuery(async (db) => {
        return await db.sql(
          `
          SELECT
            id,
            user_id,
            opening_date,
            opening_usd,
            opening_ves,
            status
          FROM cash_registers
          WHERE user_id = ?
            AND status = 'open'
            AND closing_date IS NULL
          ORDER BY id DESC
          LIMIT 1;
          `,
          cleanUserId
        );
      });

      const existingRows = getRows(existingResult);

      if (existingRows.length > 0) {
        return NextResponse.json({
          success: true,
          alreadyOpen: true,
          message: 'Este usuario ya tiene una caja abierta.',
          registerId: existingRows[0].id,
          register: existingRows[0]
        });
      }

      await runQuery(async (db) => {
        return await db.sql(
          `
          INSERT INTO cash_registers
          (
            user_id,
            opening_date,
            opening_usd,
            opening_ves,
            status
          )
          VALUES
          (
            ?,
            CURRENT_TIMESTAMP,
            ?,
            ?,
            'open'
          );
          `,
          cleanUserId,
          usd,
          ves
        );
      });

      const newRegisterResult = await runQuery(async (db) => {
        return await db.sql(
          `
          SELECT
            cr.id,
            cr.user_id,
            cr.opening_date,
            cr.closing_date,
            cr.opening_usd,
            cr.opening_ves,
            cr.closing_usd,
            cr.closing_ves,
            cr.status,
            u.name AS user_name,
            u.email AS user_email
          FROM cash_registers cr
          LEFT JOIN users u
            ON u.id = cr.user_id
          WHERE cr.user_id = ?
            AND cr.status = 'open'
            AND cr.closing_date IS NULL
          ORDER BY cr.id DESC
          LIMIT 1;
          `,
          cleanUserId
        );
      });

      const newRows = getRows(newRegisterResult);

      if (newRows.length === 0) {
        return NextResponse.json(
          {
            success: false,
            error: 'La caja fue insertada, pero no pudo ser recuperada.'
          },
          { status: 500 }
        );
      }

      const register = newRows[0];

      return NextResponse.json({
        success: true,
        alreadyOpen: false,
        message: 'Caja abierta exitosamente.',
        registerId: register.id,
        register
      });
    }

    // ========================================================
    // CERRAR CAJA
    // ========================================================

    if (action === 'close') {
      const cleanRegisterId = Number(registerId);

      if (
        !Number.isInteger(cleanRegisterId) ||
        cleanRegisterId <= 0
      ) {
        return NextResponse.json(
          {
            success: false,
            error: 'ID de caja inválido.'
          },
          { status: 400 }
        );
      }

      const finalUSD = Number(countedUSD);
      const finalVES = Number(countedBs);

      if (
        !Number.isFinite(finalUSD) ||
        !Number.isFinite(finalVES) ||
        finalUSD < 0 ||
        finalVES < 0
      ) {
        return NextResponse.json(
          {
            success: false,
            error: 'Los montos de cierre no pueden ser negativos ni inválidos.'
          },
          { status: 400 }
        );
      }

      const registerResult = await runQuery(async (db) => {
        return await db.sql(
          `
          SELECT
            id,
            user_id,
            opening_date,
            opening_usd,
            opening_ves,
            status
          FROM cash_registers
          WHERE id = ?
            AND user_id = ?
            AND status = 'open'
            AND closing_date IS NULL
          LIMIT 1;
          `,
          cleanRegisterId,
          cleanUserId
        );
      });

      const registerRows = getRows(registerResult);

      if (registerRows.length === 0) {
        return NextResponse.json(
          {
            success: false,
            error: 'La caja no existe, ya está cerrada o no pertenece al usuario.'
          },
          { status: 404 }
        );
      }

      // ======================================================
      // CALCULAR ARQUEO ANTES DE CERRAR
      // ======================================================

      const report = await runQuery(async (db) => {
        const fullRegisterResult = await db.sql(
          `
          SELECT
            cr.*,
            u.name AS user_name,
            u.email AS user_email
          FROM cash_registers cr
          LEFT JOIN users u
            ON u.id = cr.user_id
          WHERE cr.id = ?
          LIMIT 1
          `,
          cleanRegisterId
        );

        const fullRegisterRows = getRows(fullRegisterResult);

        if (fullRegisterRows.length === 0) {
          throw new Error(
            'No se pudo recuperar la caja para generar el arqueo.'
          );
        }

        return await buildCashReport(
          db,
          fullRegisterRows[0],
          finalUSD,
          finalVES
        );
      });

      // ======================================================
      // CERRAR CAJA
      // ======================================================

      await runQuery(async (db) => {
        return await db.sql(
          `
          UPDATE cash_registers
          SET
            closing_usd = ?,
            closing_ves = ?,
            closing_date = CURRENT_TIMESTAMP,
            status = 'closed'
          WHERE id = ?
            AND user_id = ?
            AND status = 'open'
            AND closing_date IS NULL;
          `,
          finalUSD,
          finalVES,
          cleanRegisterId,
          cleanUserId
        );
      });

      // ======================================================
      // VERIFICAR CIERRE
      // ======================================================

      const closedResult = await runQuery(async (db) => {
        return await db.sql(
          `
          SELECT
            cr.id,
            cr.user_id,
            cr.opening_date,
            cr.closing_date,
            cr.opening_usd,
            cr.opening_ves,
            cr.closing_usd,
            cr.closing_ves,
            cr.status,
            u.name AS user_name,
            u.email AS user_email
          FROM cash_registers cr
          LEFT JOIN users u
            ON u.id = cr.user_id
          WHERE cr.id = ?
          LIMIT 1;
          `,
          cleanRegisterId
        );
      });

      const closedRows = getRows(closedResult);

      return NextResponse.json({
        success: true,
        message: 'Caja cerrada exitosamente.',
        register:
          closedRows.length > 0
            ? closedRows[0]
            : null,
        report
      });
    }

    // ========================================================
    // ACCIÓN NO VÁLIDA
    // ========================================================

    return NextResponse.json(
      {
        success: false,
        error: 'Acción no válida.'
      },
      { status: 400 }
    );

  } catch (error: any) {
    console.error('====================================');
    console.error('ERROR POST /api/cash');
    console.error(error);
    console.error('====================================');

    return NextResponse.json(
      {
        success: false,
        error:
          error?.message ||
          'Error procesando la caja.'
      },
      { status: 500 }
    );
  }
}
