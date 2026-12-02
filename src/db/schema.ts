import { sqliteTable, text, real, integer } from 'drizzle-orm/sqlite-core';

export const products = sqliteTable('products', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  barcode: text('barcode').unique(),
  priceUsd: real('price_usd').notNull(),
  stock: real('stock').notNull().default(0),
  unitType: text('unit_type').notNull().default('unit'),
});
