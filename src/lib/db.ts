import crypto from "node:crypto";
import { neon } from "@neondatabase/serverless";

function getSql() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL environment variable is not set.");
  }
  return neon(databaseUrl);
}

let schemaPromise: Promise<void> | null = null;

async function ensureOrdersTable(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const sql = getSql();
      await sql`
        CREATE TABLE IF NOT EXISTS orders (
          id BIGSERIAL PRIMARY KEY,
          order_id TEXT UNIQUE NOT NULL,
          payment_id TEXT,
          utr TEXT,
          buyer_contact TEXT,
          preset_id TEXT NOT NULL,
          preset_title TEXT NOT NULL,
          amount_paise INTEGER NOT NULL,
          currency TEXT NOT NULL DEFAULT 'INR',
          status TEXT NOT NULL DEFAULT 'created',
          download_token TEXT UNIQUE NOT NULL,
          download_count INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          paid_at TIMESTAMPTZ
        )
      `;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS utr TEXT`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS buyer_contact TEXT`;
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }

  await schemaPromise;
}

export class UpiOrderError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "UpiOrderError";
    this.status = status;
  }
}

export async function createOrderRecord(params: {
  orderId: string;
  presetId: string;
  presetTitle: string;
  amountPaise: number;
  currency: string;
}): Promise<string> {
  await ensureOrdersTable();
  const sql = getSql();
  const downloadToken = crypto.randomBytes(24).toString("hex");

  await sql`
    INSERT INTO orders (
      order_id,
      preset_id,
      preset_title,
      amount_paise,
      currency,
      status,
      download_token
    )
    VALUES (
      ${params.orderId},
      ${params.presetId},
      ${params.presetTitle},
      ${params.amountPaise},
      ${params.currency},
      'pending_upi',
      ${downloadToken}
    )
    ON CONFLICT (order_id) DO NOTHING
  `;

  return downloadToken;
}

export async function confirmUpiOrderPayment(params: {
  orderId: string;
  presetId: string;
  utr: string;
  buyerContact?: string;
}): Promise<string> {
  await ensureOrdersTable();
  const sql = getSql();

  const existingUtr = (await sql`
    SELECT order_id
    FROM orders
    WHERE utr = ${params.utr} AND order_id <> ${params.orderId}
    LIMIT 1
  `) as Array<{ order_id: string }>;

  if (existingUtr.length > 0) {
    throw new UpiOrderError(
      "This UTR / transaction reference has already been used for another order.",
      409,
    );
  }

  const updated = (await sql`
    UPDATE orders
    SET
      status = 'paid',
      utr = ${params.utr},
      payment_id = ${params.utr},
      buyer_contact = ${params.buyerContact ?? null},
      paid_at = COALESCE(paid_at, NOW())
    WHERE order_id = ${params.orderId} AND preset_id = ${params.presetId}
    RETURNING download_token
  `) as Array<{ download_token: string }>;

  if (updated.length === 0) {
    throw new UpiOrderError("Order not found. Please start checkout again.", 404);
  }

  return updated[0].download_token;
}

export async function consumeDownloadToken(
  token: string,
): Promise<{ presetId: string; status: string } | null> {
  await ensureOrdersTable();
  const sql = getSql();

  const rows = (await sql`
    SELECT preset_id, status
    FROM orders
    WHERE download_token = ${token}
    LIMIT 1
  `) as Array<{ preset_id: string; status: string }>;

  if (rows.length === 0) {
    return null;
  }

  const record = rows[0];
  if (record.status === "paid") {
    await sql`
      UPDATE orders
      SET download_count = download_count + 1
      WHERE download_token = ${token}
    `;
  }

  return {
    presetId: record.preset_id,
    status: record.status,
  };
}
