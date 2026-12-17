
import { NextResponse } from 'next/server';
import { runQuery } from '../../../db/client';

async function getProductColumns(db: any) {
  return await db.sql('PRAGMA table_info(products)');
}

async function ensureActiveColumn(db: any) {
  const columns = await getProductColumns(db);

  const hasActive =
    Array.isArray(columns) &&
    columns.some((column: any) => column.name === 'active');

  if (!hasActive) {
    await db.sql(`
      ALTER TABLE products
      ADD COLUMN active INTEGER NOT NULL DEFAULT 1
    `);
  }
}

async function ensureUnitTypeColumn(db: any) {
  const columns = await getProductColumns(db);

  const hasUnitType =
    Array.isArray(columns) &&
    columns.some((column: any) => column.name === 'unit_type');

  if (!hasUnitType) {
    await db.sql(`
      ALTER TABLE products
      ADD COLUMN unit_type TEXT NOT NULL DEFAULT 'unit'
    `);
  }
}

// Nueva columna para almacenar el porcentaje de ganancia.
async function ensureProfitMarginColumn(db: any) {
  const columns = await getProductColumns(db);

  const hasProfitMargin =
    Array.isArray(columns) &&
    columns.some((column: any) => column.name === 'profit_margin');

  if (!hasProfitMargin) {
    await db.sql(`
      ALTER TABLE products
      ADD COLUMN profit_margin REAL NOT NULL DEFAULT 0
    `);
  }
}

const escapeSql = (value: string) =>
  value.replace(/'/g, "''");

export async function GET() {
  try {
    const products = await runQuery(async (db) => {
      await ensureActiveColumn(db);
      await ensureUnitTypeColumn(db);
      await ensureProfitMarginColumn(db);

      return await db.sql(`
        SELECT
          p.id,
          p.name,
          p.barcode,
          p.price_usd,
          p.stock,
          p.unit_type,
          p.taxable,
          p.category,
          p.cost_price,
          p.profit_margin,
          p.image_url,
          p.description,
          p.active,
          CASE
            WHEN EXISTS (
              SELECT 1
              FROM sale_items si
              WHERE si.product_id = p.id
            )
            THEN 1
            ELSE 0
          END AS has_sales
        FROM products p
        ORDER BY p.id DESC
      `);
    });

    const formattedProducts = Array.isArray(products)
      ? products.map((p: any) => ({
          id: Number(p.id),
          name: p.name,
          barcode: p.barcode || '',
          price: Number(p.price_usd || 0),
          stock: Number(p.stock || 0),
          unitType: p.unit_type === 'kg' ? 'kg' : 'unit',
          taxable:
            p.taxable !== undefined
              ? Boolean(p.taxable)
              : true,
          category: p.category || 'General',
          costPrice: Number(p.cost_price || 0),
          profitMargin: Number(p.profit_margin || 0),
          description: p.description || '',
          image: p.image_url || '',
          active: Number(p.active ?? 1) === 1,
          hasSales: Number(p.has_sales || 0) === 1,
        }))
      : [];

    return NextResponse.json(formattedProducts);
  } catch (error: any) {
    console.error('Error en GET /api/products:', error);

    return NextResponse.json(
      {
        success: false,
        error: error.message || 'Error interno del servidor',
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const {
      name,
      price,
      stock,
      unitType,
      taxable,
      barcode,
      category,
      costPrice,
      profitMargin,
      description,
      image,
      image_url,
    } = body;

    if (!name || !String(name).trim()) {
      return NextResponse.json(
        {
          success: false,
          error: 'El nombre del producto es obligatorio',
        },
        { status: 400 }
      );
    }

    const finalCost =
      costPrice !== undefined && costPrice !== null
        ? Number(costPrice)
        : 0;

    const finalProfitMargin =
      profitMargin !== undefined && profitMargin !== null
        ? Number(profitMargin)
        : 0;

    // Si se envía el porcentaje de ganancia,
    // calculamos automáticamente el precio de venta.
    // Si no se envía, conservamos el precio recibido
    // para mantener compatibilidad con el sistema actual.
    const finalPrice =
      profitMargin !== undefined && profitMargin !== null
        ? finalCost * (1 + finalProfitMargin / 100)
        : Number(price);

    const finalStock =
      stock !== undefined && stock !== null
        ? Number(stock)
        : 0;

    const finalUnitType = unitType === 'kg' ? 'kg' : 'unit';

    if (
      !Number.isFinite(finalPrice) ||
      finalPrice < 0 ||
      !Number.isFinite(finalStock) ||
      finalStock < 0 ||
      !Number.isFinite(finalCost) ||
      finalCost < 0 ||
      !Number.isFinite(finalProfitMargin) ||
      finalProfitMargin < 0
    ) {
      return NextResponse.json(
        {
          success: false,
          error: 'Precio, costo, porcentaje o stock inválido',
        },
        { status: 400 }
      );
    }

    if (
      finalUnitType === 'unit' &&
      !Number.isInteger(finalStock)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: 'El stock de productos por unidad debe ser entero',
        },
        { status: 400 }
      );
    }

    // Conservar exactamente el código introducido. Solo generar uno
    // cuando el formulario realmente no envía un código.
    const receivedBarcode =
      barcode !== undefined && barcode !== null
        ? String(barcode).trim()
        : '';

    const generatedBarcode =
      receivedBarcode ||
      '759' +
        Math.floor(100000000 + Math.random() * 900000000);

    const finalTaxable = taxable ? 1 : 0;
    const finalCategory = String(category || 'General');
    const finalDescription = String(description || '').trim();
    const finalImageUrl = String(image_url || image || '').trim();

    await runQuery(async (db) => {
      await ensureActiveColumn(db);
      await ensureUnitTypeColumn(db);
      await ensureProfitMarginColumn(db);

      return await db.sql(`
        INSERT INTO products (
          name,
          barcode,
          price_usd,
          stock,
          unit_type,
          taxable,
          category,
          cost_price,
          profit_margin,
          image_url,
          description,
          active
        )
        VALUES (
          '${escapeSql(String(name).trim())}',
          '${escapeSql(String(generatedBarcode))}',
          ${finalPrice},
          ${finalStock},
          '${finalUnitType}',
          ${finalTaxable},
          '${escapeSql(finalCategory)}',
          ${finalCost},
          ${finalProfitMargin},
          '${escapeSql(finalImageUrl)}',
          '${escapeSql(finalDescription)}',
          1
        )
      `);
    });

    return NextResponse.json({
      success: true,
      message: 'Producto registrado con éxito',
      barcode: generatedBarcode,
      price: finalPrice,
      costPrice: finalCost,
      profitMargin: finalProfitMargin,
      image: finalImageUrl,
      image_url: finalImageUrl,
      description: finalDescription,
      active: true,
      unitType: finalUnitType,
    });
  } catch (error: any) {
    console.error('Error en POST /api/products:', error);

    return NextResponse.json(
      {
        success: false,
        error: error.message || 'Error al guardar el producto',
      },
      { status: 500 }
    );
  }
}
