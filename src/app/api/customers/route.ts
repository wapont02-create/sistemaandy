
import { NextResponse } from 'next/server';
import { runQuery } from '../../../db/client';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') || '').trim();

    const result = await runQuery(async (db) => {
      if (q) {
        const search = `%${q}%`;

        return await db.sql(
          `SELECT * FROM customers
           WHERE name LIKE ? OR rif_ci LIKE ?
           ORDER BY id DESC
           LIMIT 10`,
          search,
          search
        );
      }

      return await db.sql(
        `SELECT * FROM customers
         ORDER BY id DESC
         LIMIT 20`
      );
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error('Error al obtener clientes:', error);

    return NextResponse.json(
      { success: false, error: 'Error al obtener clientes' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const name = String(body.name || '').trim();
    const rif_ci = String(body.rif_ci || '').trim();
    const phone = String(body.phone || '').trim();

    if (!name) {
      return NextResponse.json(
        { success: false, error: 'El nombre es obligatorio' },
        { status: 400 }
      );
    }

    await runQuery(async (db) => {
      return await db.sql(
        `INSERT INTO customers (name, rif_ci, phone)
         VALUES (?, ?, ?)`,
        name,
        rif_ci,
        phone
      );
    });

    // Devolver el cliente con los mismos campos
    // que utiliza el selector del POS.
    const customer = {
      name,
      rif_ci,
      phone
    };

    return NextResponse.json({
      success: true,
      message: 'Cliente registrado con éxito',
      customer
    });
  } catch (error) {
    console.error('Error al registrar cliente:', error);

    return NextResponse.json(
      {
        success: false,
        error: 'Error al registrar el cliente'
      },
      { status: 500 }
    );
  }
}
