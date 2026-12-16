/**
 * Cliente local de QZ Tray para POS Enterprise.
 * Solo se carga desde acciones del usuario en el navegador.
 */

async function getQzTray() {
  if (typeof window === 'undefined') {
    throw new Error('QZ Tray solo puede utilizarse desde el navegador.');
  }

  return import('qz-tray');
}

async function ensureQzConnection() {
  const qz = await getQzTray();

  if (!qz.websocket.isActive()) {
    await qz.websocket.connect({ retries: 2, delay: 1 });
  }

  return qz;
}

export async function findLocalPrinters(): Promise<string[]> {
  const qz = await ensureQzConnection();
  const result = await qz.printers.find();
  return Array.isArray(result) ? result : result ? [result] : [];
}

export async function printQzConnectionTest(printerName: string): Promise<void> {
  if (!printerName.trim()) {
    throw new Error('Selecciona una impresora antes de realizar la prueba.');
  }

  const qz = await ensureQzConnection();
  const config = qz.configs.create(printerName, {
    forceRaw: true,
    encoding: 'CP437',
    jobName: 'POS Enterprise - prueba de impresora',
  });

  // Prueba ESC/POS sencilla: no corta papel y solo avanza unas líneas.
  const data = [
    {
      type: 'raw' as const,
      format: 'command' as const,
      flavor: 'plain' as const,
      data: '\x1B\x40' + // Inicializar impresora.
        '\x1B\x61\x01' + // Centrar.
        '\x1B\x45\x01' + // Negrita.
        'POS ENTERPRISE\n' +
        '\x1B\x45\x00' + // Negrita desactivada.
        'PRUEBA QZ TRAY\n' +
        'USB - IMPRESION DIRECTA\n' +
        '\n\n' +
        '\x1B\x64\x02', // Avanzar dos líneas.
    },
  ];

  await qz.print(config, data);
}
