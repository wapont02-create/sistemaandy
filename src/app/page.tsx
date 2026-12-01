import ClientMenu from '@/components/ClientMenu';
import { Database } from '@sqlitecloud/drivers';

// Forzar que esta página sea dinámica y consulte la base de datos en tiempo real
export const dynamic = 'force-dynamic';

async function getProducts() {
  try {
    const connectionString =
      process.env.DATABASE_URL || process.env.SQLITECLOUD_CONNECTION_STRING;

    if (!connectionString) {
      console.error('Falta la cadena de conexión en las variables de entorno de Vercel');
      return [];
    }

    const db = new Database(connectionString);
    // Incluimos image_url en la consulta SQL
    const result: any = await db.sql(
      'SELECT id, name, description, price_usd, category, image_url FROM products;'
    );

    if (Array.isArray(result)) return result;
    if (result && Array.isArray(result.rows)) return result.rows;
    if (result && typeof result === 'object') {
      const values = Object.values(result);
      if (Array.isArray(values[0])) return values[0];
      return values;
    }

    return [];
  } catch (error) {
    console.error('Error al conectar con SQLite Cloud:', error);
    return [];
  }
}

export default async function MiniMarketMenuPage() {
  const products = await getProducts();

  const categoriesMap: { [key: string]: any[] } = {};

  if (Array.isArray(products) && products.length > 0) {
    products.forEach((prod: any) => {
      if (!prod || !prod.name) return;

      const cat = prod.category || 'VÍVERES';
      if (!categoriesMap[cat]) {
        categoriesMap[cat] = [];
      }
      categoriesMap[cat].push({
        id: prod.id || Math.random(),
        name: prod.name,
        description: prod.description || '',
        price: prod.price_usd ? Number(prod.price_usd) : 0,
        image: prod.image_url || '', // Pasamos la URL limpia de la imagen
      });
    });
  }

  const menuCategories = Object.keys(categoriesMap).map((cat) => ({
    category: cat,
    items: categoriesMap[cat],
  }));

  const totalProducts = menuCategories.reduce(
    (acc, group) => acc + group.items.length,
    0
  );

  return (
    <div className="min-h-screen bg-[#071126] text-slate-100 flex flex-col justify-between selection:bg-sky-500 selection:text-white">
      {/* Barra superior estilo POS en azul profundo */}
      <header className="sticky top-0 z-30 bg-[#0C1D3D]/95 backdrop-blur border-b border-sky-800/60 shadow-md shadow-blue-950/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-sky-400 via-blue-600 to-indigo-800 flex items-center justify-center font-extrabold text-sm tracking-wider text-white shadow-lg shadow-blue-600/30">
              MM
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                  MiniMarket
                </h1>
                <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                  POS Catalog
                </span>
              </div>
              <p className="text-xs text-sky-200/75">
                Pasillos, precios actualizados y selección rápida
              </p>
            </div>
          </div>

          {/* Indicadores rápidos de inventario visible */}
          <div className="flex items-center gap-2 sm:gap-3 text-xs">
            <div className="px-3 py-1.5 rounded-lg bg-[#102854] border border-sky-700/40 text-sky-100">
              <span className="text-sky-300/80 mr-1">Departamentos:</span>
              <span className="font-bold">{menuCategories.length}</span>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-blue-600/20 border border-blue-500/40 text-sky-100">
              <span className="text-sky-300/80 mr-1">Productos:</span>
              <span className="font-bold">{totalProducts}</span>
            </div>
          </div>
        </div>
      </header>

      {/* Cuerpo principal con marco azul */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 pb-24">
        <section className="rounded-2xl bg-gradient-to-b from-[#0E2247] to-[#09162E] border border-sky-800/50 shadow-2xl shadow-blue-950/60 overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-cyan-400 via-blue-500 to-indigo-600" />
          <div className="p-2 sm:p-4">
            <ClientMenu initialCategories={menuCategories} />
          </div>
        </section>
      </main>

      {/* Pie de página discreto estilo terminal */}
      <footer className="border-t border-sky-900/50 bg-[#060E1F] py-4 px-4 text-center text-xs text-sky-300/60">
        MiniMarket · Sistema de Catálogo y Punto de Venta
      </footer>
    </div>
  );
}
