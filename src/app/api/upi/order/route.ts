import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { presets, site } from "@/lib/content";
import { createOrderRecord } from "@/lib/db";

type UpiOrderRequest = {
  presetId?: string;
};

export async function POST(request: Request) {
  let body: UpiOrderRequest;

  try {
    body = (await request.json()) as UpiOrderRequest;
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 },
    );
  }

  const preset = presets.find((item) => item.id === body.presetId);
  if (!preset) {
    return NextResponse.json(
      { error: "Unknown preset pack requested." },
      { status: 400 },
    );
  }

  const upiId = (
    process.env.UPI_ID ??
    process.env.NEXT_PUBLIC_UPI_ID ??
    ""
  ).trim();
  const payeeName = (process.env.UPI_PAYEE_NAME ?? site.name).trim();

  if (!upiId || !upiId.includes("@")) {
    return NextResponse.json(
      {
        error:
          "UPI ID is not configured yet. Add UPI_ID (e.g. yourname@okicici) in Vercel project settings.",
      },
      { status: 500 },
    );
  }

  const orderId = `GA${Date.now()}`;
  const amountInr = (preset.pricePaise / 100).toFixed(2);
  const upiUri =
    `upi://pay?pa=${encodeURIComponent(upiId)}` +
    `&pn=${encodeURIComponent(payeeName)}` +
    `&am=${amountInr}` +
    `&cu=INR` +
    `&tn=${encodeURIComponent(preset.title)}` +
    `&tr=${encodeURIComponent(orderId)}`;

  try {
    await createOrderRecord({
      orderId,
      presetId: preset.id,
      presetTitle: preset.title,
      amountPaise: preset.pricePaise,
      currency: "INR",
    });

    const qrDataUrl = await QRCode.toDataURL(upiUri, {
      width: 280,
      margin: 2,
      color: {
        dark: "#08080d",
        light: "#ffffff",
      },
    });

    return NextResponse.json({
      orderId,
      upiId,
      payeeName,
      amountInr,
      priceLabel: preset.price ?? `₹${Math.round(preset.pricePaise / 100)}`,
      presetTitle: preset.title,
      upiUri,
      qrDataUrl,
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to start UPI checkout right now." },
      { status: 500 },
    );
  }
}
