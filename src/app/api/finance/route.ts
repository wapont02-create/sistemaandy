import { NextResponse } from 'next/server';
import { runQuery } from '@/db/client';

export const dynamic = 'force-dynamic';

function rowsOf(result: any): any[] {
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.rows)) return result.rows;
  return [];
}

async function sql(db: any, query: string, params: any[] = []) {
  return params.length ? db.sql(query, ...params) : db.sql(query);
}

async function ensureFinanceTables(db: any) {
  await sql(db, `
    CREATE TABLE IF NOT EXISTS finance_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_type TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      supplier TEXT NOT NULL DEFAULT '',
      supplier_document TEXT NOT NULL DEFAULT '',
      amount_usd REAL NOT NULL DEFAULT 0,
      exchange_rate REAL NOT NULL DEFAULT 0,
      amount_ves REAL NOT NULL DEFAULT 0,
      transaction_date TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'Pagado',
      due_date TEXT,
      is_recurring INTEGER NOT NULL DEFAULT 0,
      recurrence TEXT NOT NULL DEFAULT '',
      inventory_updated INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await sql(db, `
    CREATE TABLE IF NOT EXISTS finance_purchase_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id INTEGER NOT NULL,
      product_id INTEGER,
      product_name TEXT NOT NULL,
      barcode TEXT NOT NULL DEFAULT '',
      quantity REAL NOT NULL DEFAULT 0,
      unit_cost_usd REAL NOT NULL DEFAULT 0,
      subtotal_usd REAL NOT NULL DEFAULT 0
    )
  `);
  await sql(db, `CREATE INDEX IF NOT EXISTS idx_finance_transactions_date ON finance_transactions(transaction_date)`);
  await sql(db, `CREATE INDEX IF NOT EXISTS idx_finance_purchase_items_transaction ON finance_purchase_items(transaction_id)`);
}

function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export async function GET() {
  try {
    const result = await runQuery(async db => {
      await ensureFinanceTables(db);
      const transactionRows = rowsOf(await sql(db, `
        SELECT * FROM finance_transactions
        ORDER BY transaction_date DESC, id DESC
      `));
      const itemRows = rowsOf(await sql(db, `
        SELECT * FROM finance_purchase_items
        ORDER BY id ASC
      `));
      let salesRows: any[] = [];
      try {
        salesRows = rowsOf(await sql(db, `
          SELECT id, total_usd, total_ves, created_at
          FROM sales
          WHERE (status = 'completada' OR status IS NULL)
          ORDER BY created_at DESC
        `));
      } catch (error) {
        console.warn('No fue posible consultar ventas para el resumen financiero:', error);
      }

      const itemsByTransaction = new Map<number, any[]>();
      for (const item of itemRows) {
        const id = Number(item.transaction_id);
        const list = itemsByTransaction.get(id) || [];
        list.push({
          id: Number(item.id),
          productId: item.product_id === null ? null : Number(item.product_id),
          productName: item.product_name,
          barcode: item.barcode || '',
          quantity: Number(item.quantity) || 0,
          unitCostUSD: Number(item.unit_cost_usd) || 0,
          subtotalUSD: Number(item.subtotal_usd) || 0,
        });
        itemsByTransaction.set(id, list);
      }

      return {
        transactions: transactionRows.map(item => ({
          id: Number(item.id),
          type: item.transaction_type,
          category: item.category || '',
          description: item.description,
          supplier: item.supplier || '',
          supplierDocument: item.supplier_document || '',
          amountUSD: Number(item.amount_usd) || 0,
          exchangeRate: Number(item.exchange_rate) || 0,
          amountVES: Number(item.amount_ves) || 0,
          date: item.transaction_date,
          paymentStatus: item.payment_status || 'Pagado',
          dueDate: item.due_date || '',
          isRecurring: Number(item.is_recurring) === 1,
          recurrence: item.recurrence || '',
          inventoryUpdated: Number(item.inventory_updated) === 1,
          notes: item.notes || '',
          createdAt: item.created_at || '',
          items: itemsByTransaction.get(Number(item.id)) || [],
        })),
        sales: salesRows.map(sale => ({
          id: Number(sale.id),
          amountUSD: Number(sale.total_usd) || 0,
          amountVES: Number(sale.total_ves) || 0,
          date: sale.created_at || '',
        })),
      };
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    console.error('GET /api/finance:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'No se pudo consultar Finanzas.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const type = String(body.type || '');
    const allowedTypes = ['fixed_expense', 'operational_expense', 'inventory_purchase'];
    if (!allowedTypes.includes(type)) {
      return NextResponse.json({ success: false, error: 'Tipo de movimiento inválido.' }, { status: 400 });
    }

    const description = String(body.description || '').trim();
    const category = String(body.category || '').trim();
    const supplier = String(body.supplier || '').trim();
    const supplierDocument = String(body.supplierDocument || '').trim();
    const date = String(body.date || '').trim();
    const exchangeRate = Number(body.exchangeRate);
    const inventoryUpdated = type === 'inventory_purchase' && body.inventoryUpdated === true;
    const items = Array.isArray(body.items) ? body.items : [];
    let amountUSD = Number(body.amountUSD);

    if (!description || !date || !Number.isFinite(exchangeRate) || exchangeRate <= 0) {
      return NextResponse.json({ success: false, error: 'Completa descripción, fecha y tasa de cambio válida.' }, { status: 400 });
    }
    if (type === 'inventory_purchase' && inventoryUpdated && items.length === 0) {
      return NextResponse.json({ success: false, error: 'Agrega al menos un producto para actualizar las existencias.' }, { status: 400 });
    }

    const normalizedItems = items.map((item: any) => ({
      productId: Number(item.productId) || 0,
      productName: String(item.productName || '').trim(),
      barcode: String(item.barcode || '').trim(),
      quantity: Number(item.quantity),
      unitCostUSD: Number(item.unitCostUSD),
    }));

    if (type === 'inventory_purchase' && normalizedItems.length > 0) {
      for (const item of normalizedItems) {
        if (!Number.isFinite(item.quantity) || item.quantity <= 0 || !Number.isFinite(item.unitCostUSD) || item.unitCostUSD < 0) {
          return NextResponse.json({ success: false, error: 'Revisa las cantidades y costos de los productos comprados.' }, { status: 400 });
        }
      }
      const itemTotal = normalizedItems.reduce((sum: number, item: any) => sum + item.quantity * item.unitCostUSD, 0);
      if (!Number.isFinite(amountUSD) || amountUSD <= 0) amountUSD = round2(itemTotal);
      if (Math.abs(amountUSD - itemTotal) > 0.02) {
        return NextResponse.json({ success: false, error: 'El total de la compra no coincide con el detalle de productos.' }, { status: 400 });
      }
    }

    if (!Number.isFinite(amountUSD) || amountUSD <= 0) {
      return NextResponse.json({ success: false, error: 'El monto debe ser mayor que cero.' }, { status: 400 });
    }

    const paymentStatus = body.paymentStatus === 'Pendiente' ? 'Pendiente' : 'Pagado';
    const dueDate = String(body.dueDate || '').trim();
    const isRecurring = type === 'fixed_expense' && body.isRecurring === true;
    const recurrence = isRecurring ? String(body.recurrence || 'Mensual') : '';
    const notes = String(body.notes || '').trim();
    const amountVES = round2(amountUSD * exchangeRate);

    const created = await runQuery(async db => {
      await ensureFinanceTables(db);
      await sql(db, 'BEGIN TRANSACTION');
      try {
      await sql(db, `
        INSERT INTO finance_transactions (
          transaction_type, category, description, supplier, supplier_document,
          amount_usd, exchange_rate, amount_ves, transaction_date,
          payment_status, due_date, is_recurring, recurrence,
          inventory_updated, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        type, category, description, supplier, supplierDocument,
        amountUSD, exchangeRate, amountVES, date,
        paymentStatus, dueDate || null, isRecurring ? 1 : 0, recurrence,
        inventoryUpdated ? 1 : 0, notes,
      ]);

      const idRows = rowsOf(await sql(db, 'SELECT last_insert_rowid() AS id'));
      const transactionId = Number(idRows[0]?.id);
      if (!transactionId) throw new Error('No se pudo identificar el movimiento guardado.');

      for (const item of normalizedItems) {
        let productName = item.productName;
        let barcode = item.barcode;
        let product: any = null;

        if (item.productId > 0 || inventoryUpdated) {
          const productRows = rowsOf(await sql(db, `
            SELECT id, name, barcode, stock, cost_price, unit_type
            FROM products WHERE id = ? LIMIT 1
          `, [item.productId]));
          product = productRows[0];
          if (!product) throw new Error(`No se encontró el producto seleccionado (ID ${item.productId}).`);
          productName = String(product.name || productName);
          barcode = String(product.barcode || barcode || '');
          if (product.unit_type !== 'kg' && !Number.isInteger(item.quantity)) {
            throw new Error(`La cantidad de ${productName} debe ser un número entero.`);
          }
        }

        const subtotal = round2(item.quantity * item.unitCostUSD);
        await sql(db, `
          INSERT INTO finance_purchase_items (
            transaction_id, product_id, product_name, barcode,
            quantity, unit_cost_usd, subtotal_usd
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `, [transactionId, item.productId > 0 ? item.productId : null, productName || 'Artículo de compra', barcode, item.quantity, item.unitCostUSD, subtotal]);

        if (inventoryUpdated && product) {
          const oldStock = Number(product.stock) || 0;
          const oldCost = Number(product.cost_price) || 0;
          const newStock = oldStock + item.quantity;
          const weightedCost = newStock > 0
            ? ((oldStock * oldCost) + (item.quantity * item.unitCostUSD)) / newStock
            : item.unitCostUSD;
          await sql(db, `
            UPDATE products
            SET stock = ?, cost_price = ?
            WHERE id = ?
          `, [newStock, round2(weightedCost), item.productId]);
        }
      }

      await sql(db, 'COMMIT');
      return { id: transactionId };
      } catch (error) {
        try { await sql(db, 'ROLLBACK'); } catch (rollbackError) { console.error('Error haciendo rollback de Finanzas:', rollbackError); }
        throw error;
      }
    });

    return NextResponse.json({
      success: true,
      transaction: {
        id: created.id,
        type,
        amountUSD,
        amountVES,
        inventoryUpdated,
      },
    });
  } catch (error: any) {
    console.error('POST /api/finance:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'No se pudo registrar el movimiento financiero.' },
      { status: 500 }
    );
  }
}
