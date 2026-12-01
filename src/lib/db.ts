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

export type OrderStatus =
  | "created"
  | "pending_upi"
  | "pending_approval"
  | "paid"
  | "rejected";

export type OrderRecord = {
  orderId: string;
  presetId: string;
  presetTitle: string;
  amountPaise: number;
  currency: string;
  status: string;
  utr: string | null;
  buyerContact: string | null;
  downloadToken: string;
  downloadCount: number;
  createdAt: string;
  paidAt: string | null;
};

type RawOrderRow = {
  order_id: string;
  preset_id: string;
  preset_title: string;
  amount_paise: number;
  currency: string;
  status: string;
  utr: string | null;
  buyer_contact: string | null;
  download_token: string;
  download_count: number;
  created_at: string | Date;
  paid_at: string | Date | null;
};

function mapOrderRow(row: RawOrderRow): OrderRecord {
  return {
    orderId: row.order_id,
    presetId: row.preset_id,
    presetTitle: row.preset_title,
    amountPaise: Number(row.amount_paise),
    currency: row.currency,
    status: row.status,
    utr: row.utr,
    buyerContact: row.buyer_contact,
    downloadToken: row.download_token,
    downloadCount: Number(row.download_count),
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at),
    paidAt:
      row.paid_at instanceof Date
        ? row.paid_at.toISOString()
        : row.paid_at
          ? String(row.paid_at)
          : null,
  };
}

export async function confirmUpiOrderPayment(params: {
  orderId: string;
  presetId: string;
  utr: string;
  buyerContact?: string;
}): Promise<{ downloadToken: string; status: string }> {
  await ensureOrdersTable();
  const sql = getSql();

  const existingOrder = (await sql`
    SELECT status, download_token
    FROM orders
    WHERE order_id = ${params.orderId} AND preset_id = ${params.presetId}
    LIMIT 1
  `) as Array<{ status: string; download_token: string }>;

  if (existingOrder.length === 0) {
    throw new UpiOrderError("Order not found. Please start checkout again.", 404);
  }

  if (existingOrder[0].status === "paid") {
    return {
      downloadToken: existingOrder[0].download_token,
      status: "paid",
    };
  }

  if (existingOrder[0].status === "rejected") {
    throw new UpiOrderError(
      "This order was rejected. Please start a fresh checkout.",
      400,
    );
  }

  const existingUtr = (await sql`
    SELECT order_id
    FROM orders
    WHERE utr = ${params.utr} AND order_id <> ${params.orderId}
    LIMIT 1
  `) as Array<{ order_id: string }>;

  if (existingUtr.length > 0) {
    throw new UpiOrderError(
      "This UPI Ref No has already been used for another order.",
      409,
    );
  }

  const updated = (await sql`
    UPDATE orders
    SET
      status = 'pending_approval',
      utr = ${params.utr},
      payment_id = ${params.utr},
      buyer_contact = ${params.buyerContact ?? null}
    WHERE order_id = ${params.orderId} AND preset_id = ${params.presetId}
    RETURNING download_token, status
  `) as Array<{ download_token: string; status: string }>;

  if (updated.length === 0) {
    throw new UpiOrderError("Order not found. Please start checkout again.", 404);
  }

  return {
    downloadToken: updated[0].download_token,
    status: updated[0].status,
  };
}

export async function getOrderByToken(
  token: string,
): Promise<OrderRecord | null> {
  await ensureOrdersTable();
  const sql = getSql();

  const rows = (await sql`
    SELECT
      order_id,
      preset_id,
      preset_title,
      amount_paise,
      currency,
      status,
      utr,
      buyer_contact,
      download_token,
      download_count,
      created_at,
      paid_at
    FROM orders
    WHERE download_token = ${token}
    LIMIT 1
  `) as RawOrderRow[];

  return rows.length > 0 ? mapOrderRow(rows[0]) : null;
}

export async function listOrders(limit = 100): Promise<OrderRecord[]> {
  await ensureOrdersTable();
  const sql = getSql();
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));

  const rows = (await sql`
    SELECT
      order_id,
      preset_id,
      preset_title,
      amount_paise,
      currency,
      status,
      utr,
      buyer_contact,
      download_token,
      download_count,
      created_at,
      paid_at
    FROM orders
    ORDER BY
      CASE status
        WHEN 'pending_approval' THEN 0
        WHEN 'pending_upi' THEN 1
        WHEN 'paid' THEN 2
        ELSE 3
      END,
      created_at DESC
    LIMIT ${safeLimit}
  `) as RawOrderRow[];

  return rows.map(mapOrderRow);
}

export async function reviewOrder(params: {
  orderId: string;
  decision: "approve" | "reject";
}): Promise<OrderRecord> {
  await ensureOrdersTable();
  const sql = getSql();

  if (params.decision === "approve") {
    const rows = (await sql`
      UPDATE orders
      SET
        status = 'paid',
        paid_at = COALESCE(paid_at, NOW())
      WHERE order_id = ${params.orderId}
      RETURNING
        order_id,
        preset_id,
        preset_title,
        amount_paise,
        currency,
        status,
        utr,
        buyer_contact,
        download_token,
        download_count,
        created_at,
        paid_at
    `) as RawOrderRow[];

    if (rows.length === 0) {
      throw new UpiOrderError("Order not found.", 404);
    }

    return mapOrderRow(rows[0]);
  }

  const rows = (await sql`
    UPDATE orders
    SET
      status = 'rejected',
      paid_at = NULL
    WHERE order_id = ${params.orderId}
    RETURNING
      order_id,
      preset_id,
      preset_title,
      amount_paise,
      currency,
      status,
      utr,
      buyer_contact,
      download_token,
      download_count,
      created_at,
      paid_at
  `) as RawOrderRow[];

  if (rows.length === 0) {
    throw new UpiOrderError("Order not found.", 404);
  }

  return mapOrderRow(rows[0]);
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
