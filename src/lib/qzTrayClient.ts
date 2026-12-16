
async function getQzTray() {
  if (typeof window === "undefined") {
    throw new Error("QZ Tray solo puede utilizarse desde el navegador.");
  }

  return import("qz-tray");
}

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

export async function findLocalPrinters(): Promise<string[]> {
  const qz = await ensureQzConnection();
  const result = await qz.printers.find();

  return Array.isArray(result)
    ? result
    : result
      ? [result]
      : [];
}

export async function printQzConnectionTest(
  printerName: string
): Promise<void> {
  if (!printerName.trim()) {
    throw new Error("Selecciona una impresora.");
  }

  const qz = await ensureQzConnection();

  const config = qz.configs.create(printerName, {
    forceRaw: true,
    encoding: "CP437",
    jobName: "POS Enterprise - prueba de impresora",
  });

  const data = [
    {
      type: "raw",
      format: "command",
      flavor: "plain",
      data:
        "\x1B\x40" +
        "\x1B\x61\x01" +
        "\x1B\x45\x01" +
        "POS ENTERPRISE\n" +
        "\x1B\x45\x00" +
        "PRUEBA QZ TRAY\n" +
        "USB - IMPRESION DIRECTA\n\n\n",
    },
  ];

  await qz.print(config, data);
}
