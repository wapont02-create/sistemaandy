
import { sqliteTable, text, real, integer } from 'drizzle-orm/sqlite-core';

export const products = sqliteTable('products', {
  id: integer('id').primaryKey({ autoIncrement: true }),

  name: text('name').notNull(),

  barcode: text('barcode').unique(),

  // Precio de venta en dólares
  priceUsd: real('price_usd').notNull(),

  // Nuevo: precio de compra en dólares
  costPriceUsd: real('cost_price_usd').notNull().default(0),

  // Nuevo: porcentaje de ganancia
  profitMargin: real('profit_margin').notNull().default(0),

  stock: real('stock').notNull().default(0),

  unitType: text('unit_type').notNull().default('unit'),
});
