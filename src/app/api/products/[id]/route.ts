
import { NextResponse } from 'next/server';
import { runQuery } from '../../../../db/client';

type RouteContext = {
  params: Promise<{ id: string }> | { id: string };
};

function isValidId(id: string) {
  return /^\d+$/.test(id) && Number(id) > 0;
}

async function ensureActiveColumn(db: any) {
  const columns = await db.sql('PRAGMA table_info(products);');

  const exists = Array.isArray(columns)
    ? columns.some((column: any) => column.name === 'active')
    : false;

  if (!exists) {
    await db.sql(`
      ALTER TABLE products
      ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
    `);
  }
}

async function ensureUnitTypeColumn(db: any) {
  const columns = await db.sql('PRAGMA table_info(products);');

  const exists = Array.isArray(columns)
    ? columns.some((column: any) => column.name === 'unit_type')
    : false;

  if (!exists) {
    await db.sql(`
      ALTER TABLE products
      ADD COLUMN unit_type TEXT NOT NULL DEFAULT 'unit';
    `);
  }
}

async function ensureProfitMarginColumn(db: any) {
  const columns = await db.sql('PRAGMA table_info(products);');

  const exists = Array.isArray(columns)
    ? columns.some((column: any) => column.name === 'profit_margin')
    : false;

  if (!exists) {
    await db.sql(`
      ALTER TABLE products
      ADD COLUMN profit_margin REAL NOT NULL DEFAULT 0;
    `);
  }
}

function escapeSql(value: string) {
  return value.replace(/'/g, "''");
}

function toNumber(value: unknown): number {
  if (typeof value === 'string') {
    return Number(value.trim().replace(',', '.'));
  }

  return Number(value);
}

function isValidStock(stock: number, unitType: string) {
  if (!Number.isFinite(stock) || stock < 0) {
    return false;
  }

  if (unitType === 'unit' && !Number.isInteger(stock)) {
    return false;
  }

  return true;
}

function extractRows(result: any): any[] {
  if (Array.isArray(result)) return result;
  if (result?.rows && Array.isArray(result.rows)) return result.rows;
  return [];
}

export async function PUT(
  request: Request,
  { params }: RouteContext
) {
  try {
    const { id } = await params;

    if (!isValidId(id)) {
      return NextResponse.json(
        {
          success: false,
          error: 'ID de producto inválido',
        },
        { status: 400 }
      );
    }

    const productId = Number(id);
    const body = await request.json();

    const {
      name,
      price,
      stock,
      taxable,
      barcode,
      category,
      costPrice,
      profitMargin,
      description,
      image,
      image_url,
      active,
      unitType,
    } = body;

    const hasProfitMargin = Object.prototype.hasOwnProperty.call(
      body,
      'profitMargin'
    );

    // Activar o desactivar sin modificar los demás datos.
    if (
      Object.prototype.hasOwnProperty.call(body, 'active') &&
      name === undefined &&
      price === undefined &&
      stock === undefined &&
      taxable === undefined &&
      barcode === undefined &&
      category === undefined &&
      costPrice === undefined &&
      profitMargin === undefined &&
      description === undefined &&
      image === undefined &&
      image_url === undefined &&
      unitType === undefined
    ) {
      if (typeof active !== 'boolean') {
        return NextResponse.json(
          {
            success: false,
            error: 'El estado del producto debe ser verdadero o falso',
          },
          { status: 400 }
        );
      }

      await runQuery(async (db) => {
        await ensureActiveColumn(db);
        await ensureUnitTypeColumn(db);
        await ensureProfitMarginColumn(db);

        return await db.sql(`
          UPDATE products
          SET active = ${active ? 1 : 0}
          WHERE id = ${productId};
        `);
      });

      return NextResponse.json({
        success: true,
        active,
        message: active
          ? 'Producto reactivado correctamente'
          : 'Producto desactivado correctamente',
      });
    }

    // Actualización exclusiva del stock.
    const hasOnlyStock =
      stock !== undefined &&
      name === undefined &&
      price === undefined &&
      taxable === undefined &&
      barcode === undefined &&
      category === undefined &&
      costPrice === undefined &&
      profitMargin === undefined &&
      description === undefined &&
      image === undefined &&
      image_url === undefined &&
      active === undefined &&
      unitType === undefined;

    if (hasOnlyStock) {
      const finalStock = toNumber(stock);

      const stockResult = await runQuery(async (db) => {
        await ensureActiveColumn(db);
        await ensureUnitTypeColumn(db);
        await ensureProfitMarginColumn(db);

        return await db.sql(`
          SELECT unit_type
          FROM products
          WHERE id = ${productId}
          LIMIT 1;
        `);
      });

      const stockRows = extractRows(stockResult);

      if (stockRows.length === 0) {
        return NextResponse.json(
          {
            success: false,
            error: 'Producto no encontrado',
          },
          { status: 404 }
        );
      }

      const currentUnitType =
        stockRows[0].unit_type === 'kg' ? 'kg' : 'unit';

      if (!isValidStock(finalStock, currentUnitType)) {
        return NextResponse.json(
          {
            success: false,
            error:
              currentUnitType === 'kg'
                ? 'Stock inválido. Introduce una cantidad válida en kilogramos.'
                : 'Stock inválido. Los productos por unidad requieren cantidades enteras.',
          },
          { status: 400 }
        );
      }

      await runQuery(async (db) => {
        return await db.sql(`
          UPDATE products
          SET stock = ${finalStock}
          WHERE id = ${productId};
        `);
      });

      return NextResponse.json({
        success: true,
        message: 'Stock actualizado correctamente',
      });
    }

    // Edición completa del producto.
    if (
      name === undefined ||
      price === undefined ||
      stock === undefined
    ) {
      return NextResponse.json(
        {
          success: false,
          error: 'Faltan datos obligatorios del producto',
        },
        { status: 400 }
      );
    }

    const finalName = String(name).trim();
    const receivedPrice = toNumber(price);
    const finalStock = toNumber(stock);
    const finalTaxable = taxable ? 1 : 0;
    const finalCategory = String(category || 'General').trim();
    const receivedCost =
      costPrice !== undefined ? toNumber(costPrice) : undefined;
    const receivedMargin =
      hasProfitMargin ? toNumber(profitMargin) : undefined;

    const finalDescription = String(description || '').trim();
    const finalImageUrl = String(image_url || image || '').trim();
    const finalBarcode = String(barcode || '').trim();

    if (
      !finalName ||
      !Number.isFinite(receivedPrice) ||
      receivedPrice < 0 ||
      (receivedCost !== undefined &&
        (!Number.isFinite(receivedCost) || receivedCost < 0)) ||
      (receivedMargin !== undefined &&
        (!Number.isFinite(receivedMargin) || receivedMargin < 0))
    ) {
      return NextResponse.json(
        {
          success: false,
          error: 'Nombre, precio, costo o porcentaje de ganancia inválido',
        },
        { status: 400 }
      );
    }

    if (
      unitType !== undefined &&
      unitType !== 'unit' &&
      unitType !== 'kg'
    ) {
      return NextResponse.json(
        {
          success: false,
          error: 'La unidad de control debe ser unit o kg',
        },
        { status: 400 }
      );
    }

    const cleanName = escapeSql(finalName);
    const cleanCategory = escapeSql(finalCategory);
    const cleanDescription = escapeSql(finalDescription);
    const cleanImageUrl = escapeSql(finalImageUrl);
    const cleanBarcode = escapeSql(finalBarcode);

    const updateResult = await runQuery(async (db) => {
      await ensureActiveColumn(db);
      await ensureUnitTypeColumn(db);
      await ensureProfitMarginColumn(db);

      // Recuperar datos actuales para conservar valores no enviados.
      const currentResult = await db.sql(`
        SELECT
          unit_type,
          cost_price,
          profit_margin,
          price_usd
        FROM products
        WHERE id = ${productId}
        LIMIT 1;
      `);

      const currentRows = extractRows(currentResult);

      if (currentRows.length === 0) {
        return { notFound: true };
      }

      const currentProduct = currentRows[0];

      const finalUnitType =
        unitType !== undefined
          ? unitType
          : currentProduct.unit_type === 'kg'
            ? 'kg'
            : 'unit';

      if (!isValidStock(finalStock, finalUnitType)) {
        return {
          invalidStock: true,
          unitType: finalUnitType,
        };
      }

      const finalCost =
        receivedCost !== undefined
          ? receivedCost
          : Number(currentProduct.cost_price || 0);

      const finalProfitMargin =
        receivedMargin !== undefined
          ? receivedMargin
          : Number(currentProduct.profit_margin || 0);

      // Solo recalcular cuando el frontend envía explícitamente
      // el porcentaje de ganancia. Así no se alteran los precios
      // de productos antiguos ni de actualizaciones compatibles.
      const finalPrice = hasProfitMargin
        ? Number(
            (
              finalCost *
              (1 + finalProfitMargin / 100)
            ).toFixed(2)
          )
        : receivedPrice;

      if (
        !Number.isFinite(finalCost) ||
        finalCost < 0 ||
        !Number.isFinite(finalProfitMargin) ||
        finalProfitMargin < 0 ||
        !Number.isFinite(finalPrice) ||
        finalPrice < 0
      ) {
        return { invalidPrice: true };
      }

      await db.sql(`
        UPDATE products
        SET
          name = '${cleanName}',
          price_usd = ${finalPrice},
          stock = ${finalStock},
          unit_type = '${finalUnitType}',
          taxable = ${finalTaxable},
          category = '${cleanCategory}',
          cost_price = ${finalCost},
          profit_margin = ${finalProfitMargin},
          image_url = '${cleanImageUrl}',
          description = '${cleanDescription}'
          ${finalBarcode ? `, barcode = '${cleanBarcode}'` : ''}
        WHERE id = ${productId};
      `);

      // Leer nuevamente el registro para confirmar que SQLite Cloud
      // realmente persistió los cambios antes de informar éxito.
      const verifyResult = await db.sql(`
        SELECT
          id,
          name,
          barcode,
          price_usd,
          stock,
          category,
          cost_price,
          profit_margin
        FROM products
        WHERE id = ${productId}
        LIMIT 1;
      `);

      const verifiedRows = extractRows(verifyResult);
      const saved = verifiedRows[0];

      const numericMatches = (actual: unknown, expected: number) =>
        Number.isFinite(Number(actual)) &&
        Math.abs(Number(actual) - expected) < 0.000001;

      if (
        !saved ||
        String(saved.name ?? '') !== finalName ||
        !numericMatches(saved.price_usd, finalPrice) ||
        !numericMatches(saved.stock, finalStock) ||
        String(saved.category ?? '') !== finalCategory ||
        !numericMatches(saved.cost_price, finalCost) ||
        !numericMatches(saved.profit_margin, finalProfitMargin) ||
        (finalBarcode && String(saved.barcode ?? '') !== finalBarcode)
      ) {
        return { notPersisted: true };
      }

      return {
        success: true,
        unitType: finalUnitType,
        price: finalPrice,
        costPrice: finalCost,
        profitMargin: finalProfitMargin,
        barcode: saved.barcode || '',
      };
    });

    if (updateResult?.notFound) {
      return NextResponse.json(
        {
          success: false,
          error: 'Producto no encontrado',
        },
        { status: 404 }
      );
    }

    if (updateResult?.notPersisted) {
      return NextResponse.json(
        {
          success: false,
          error: 'La base de datos no confirmó los cambios. El producto no se reportó como actualizado.',
        },
        { status: 500 }
      );
    }

    if (updateResult?.invalidStock) {
      return NextResponse.json(
        {
          success: false,
          error:
            updateResult.unitType === 'kg'
              ? 'Stock inválido. Introduce una cantidad válida en kilogramos.'
              : 'Stock inválido. Los productos por unidad requieren cantidades enteras.',
        },
        { status: 400 }
      );
    }

    if (updateResult?.invalidPrice) {
      return NextResponse.json(
        {
          success: false,
          error: 'No se pudo calcular un precio de venta válido.',
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Producto actualizado correctamente',
      description: finalDescription,
      unitType: updateResult?.unitType,
      price: updateResult?.price,
      costPrice: updateResult?.costPrice,
      profitMargin: updateResult?.profitMargin,
      barcode: updateResult?.barcode,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'Error interno al actualizar';

    console.error('Error al actualizar el producto:', error);

    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: RouteContext
) {
  try {
    const { id } = await params;

    if (!isValidId(id)) {
      return NextResponse.json(
        {
          success: false,
          error: 'ID de producto inválido',
        },
        { status: 400 }
      );
    }

    const productId = Number(id);

    // Garantiza que las columnas necesarias existan.
    await runQuery(async (db) => {
      await ensureActiveColumn(db);
      await ensureUnitTypeColumn(db);
      await ensureProfitMarginColumn(db);
    });

    // Comprobar ventas asociadas antes de intentar borrar.
    const salesResult = await runQuery(async (db) => {
      return await db.sql(`
        SELECT COUNT(*) AS total
        FROM sale_items
        WHERE product_id = ${productId};
      `);
    });

    const salesRows = extractRows(salesResult);
    const salesCount =
      salesRows.length > 0
        ? Number(salesRows[0].total || 0)
        : 0;

    if (salesCount > 0) {
      await runQuery(async (db) => {
        return await db.sql(`
          UPDATE products
          SET active = 0
          WHERE id = ${productId};
        `);
      });

      return NextResponse.json({
        success: true,
        deactivated: true,
        message:
          'El producto tiene ventas asociadas. Se desactivó para proteger el historial.',
      });
    }

    // Si no tiene ventas, intentar eliminarlo definitivamente.
    try {
      await runQuery(async (db) => {
        return await db.sql(`
          DELETE FROM products
          WHERE id = ${productId};
        `);
      });

      return NextResponse.json({
        success: true,
        deactivated: false,
        message: 'Producto eliminado definitivamente',
      });
    } catch (deleteError: unknown) {
      const message =
        deleteError instanceof Error
          ? deleteError.message
          : '';

      if (/foreign key|constraint failed/i.test(message)) {
        // Otra tabla lo referencia: conservarlo y desactivarlo.
        await runQuery(async (db) => {
          return await db.sql(`
            UPDATE products
            SET active = 0
            WHERE id = ${productId};
          `);
        });

        return NextResponse.json({
          success: true,
          deactivated: true,
          message:
            'El producto está relacionado con otros registros. Se desactivó para proteger los datos.',
        });
      }

      throw deleteError;
    }
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'Error interno al eliminar';

    console.error('Error al eliminar el producto:', error);

    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
