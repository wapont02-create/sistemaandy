'use client';

import { useRouter } from 'next/navigation';

export default function PuntoDeVentaPage() {
  const router = useRouter();

  const handleLoginClick = () => {
    router.push('/login');
  };

  return (
    <main className="min-h-screen bg-[#071126] text-slate-100 flex items-center justify-center px-4 selection:bg-sky-500 selection:text-white">
      <div className="w-full max-w-md rounded-2xl bg-gradient-to-b from-[#0E2247] to-[#09162E] border border-sky-800/60 shadow-2xl shadow-blue-950/70 p-8 text-center">
        <div className="mx-auto mb-5 h-12 w-12 rounded-xl bg-gradient-to-br from-sky-400 via-blue-600 to-indigo-800 flex items-center justify-center font-extrabold text-sm tracking-wider text-white shadow-lg shadow-blue-600/30">
          POS
        </div>

        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mb-6">
          Bienvenido a tu punto de ventas Enterprise
        </h1>

        <button
          type="button"
          onClick={handleLoginClick}
          className="w-full py-3.5 px-6 rounded-xl bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white font-semibold text-base shadow-lg shadow-blue-600/30 transition-colors cursor-pointer"
        >
          Iniciar sesión
        </button>
      </div>
    </main>
  );
}
