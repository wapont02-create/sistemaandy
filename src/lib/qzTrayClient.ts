
/**
 * POS ENTERPRISE
 * Cliente de impresión directa mediante QZ Tray.
 *
 * Funciones:
 * - Conectar con QZ Tray instalado en Windows.
 * - Detectar impresoras disponibles.
 * - Probar impresión directa mediante comandos ESC/POS.
 *
 * IMPORTANTE:
 * Esta versión no modifica el sistema de impresión de tickets
 * ni sustituye todavía la impresión actual de etiquetas.
 */

async function getQzTray() {
  if (typeof window === "undefined") {
    throw new Error(
      "QZ Tray solo puede utilizarse desde el navegador."
    );
  }

  return import("qz-tray");
}

/**
 * Establece conexión con QZ Tray.
 */
async function ensureQzConnection() {
  const qz = await getQzTray();

  if (!qz.websocket.isActive()) {
    await qz.websocket.connect({
      retries: 2,
      delay: 1,
    });
  }

  return qz;
}

/**
 * Detecta las impresoras instaladas en la computadora.
 */
export async function findLocalPrinters(): Promise<string[]> {
  try {
    const qz = await ensureQzConnection();

    const result = await qz.printers.find();

    if (Array.isArray(result)) {
      return result;
    }

    if (typeof result === "string" && result.trim()) {
      return [result];
    }

    return [];
  } catch (error) {
    console.error(
      "POS Enterprise - Error detectando impresoras:",
      error
    );

    throw new Error(
      error instanceof Error
        ? error.message
        : "No fue posible detectar las impresoras."
    );
  }
}

/**
 * Envía una prueba ESC/POS a la impresora seleccionada.
 *
 * Se utiliza string[] para ajustarse directamente
 * al tipo admitido por qz.print(), evitando el error
 * de incompatibilidad PrintData[] del build.
 */
export async function printQzConnectionTest(
  printerName: string
): Promise<void> {
  if (!printerName || !printerName.trim()) {
    throw new Error("Selecciona una impresora.");
  }

  try {
    const qz = await ensureQzConnection();

    const config = qz.configs.create(printerName, {
      forceRaw: true,
      encoding: "CP437",
      jobName: "POS Enterprise - prueba de impresora",
    });

    const data: string[] = [
      "\x1B\x40",
      "\x1B\x61\x01",
      "\x1B\x45\x01",
      "POS ENTERPRISE\n",
      "\x1B\x45\x00",
      "PRUEBA QZ TRAY\n",
      "USB - IMPRESION DIRECTA\n",
      "IMPRESORA: " + printerName + "\n",
      "\n",
      "\n",
      "\x1D\x56\x00",
    ];

    await qz.print(config, data);
  } catch (error) {
    console.error(
      "POS Enterprise - Error en prueba de impresión:",
      error
    );

    throw new Error(
      error instanceof Error
        ? error.message
        : "No fue posible imprimir la prueba."
    );
  }
}
