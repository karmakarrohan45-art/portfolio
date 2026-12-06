import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { findCatalogItem, site } from "@/lib/content";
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

  const preset = findCatalogItem(body.presetId);
  if (!preset) {
    return NextResponse.json(
      { error: "Unknown item requested." },
      { status: 400 },
    );
  }

  const primaryUpiId = (
    process.env.UPI_ID ??
    process.env.NEXT_PUBLIC_UPI_ID ??
    ""
  ).trim();
  const secondaryUpiId = (
    process.env.UPI_SECONDARY_ID ??
    process.env.NEXT_PUBLIC_UPI_SECONDARY_ID ??
    ""
  ).trim();
  const payeeName = (process.env.UPI_PAYEE_NAME ?? site.name).trim();

  if (!primaryUpiId || !primaryUpiId.includes("@")) {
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

  const buildUpiUri = (vpa: string) =>
    `upi://pay?pa=${encodeURIComponent(vpa)}` +
    `&pn=${encodeURIComponent(payeeName)}` +
    `&am=${amountInr}` +
    `&cu=INR` +
    `&tn=${encodeURIComponent(preset.title)}` +
    `&tr=${encodeURIComponent(orderId)}`;

  const configuredIds = [
    { label: "GPay / Any UPI", upiId: primaryUpiId },
    ...(secondaryUpiId && secondaryUpiId.includes("@") && secondaryUpiId !== primaryUpiId
      ? [{ label: "Paytm UPI", upiId: secondaryUpiId }]
      : []),
  ];

  try {
    await createOrderRecord({
      orderId,
      presetId: preset.id,
      presetTitle: preset.title,
      amountPaise: preset.pricePaise,
      currency: "INR",
    });

    const upiOptions = await Promise.all(
      configuredIds.map(async (item) => {
        const uri = buildUpiUri(item.upiId);
        const qr = await QRCode.toDataURL(uri, {
          width: 280,
          margin: 2,
          color: {
            dark: "#08080d",
            light: "#ffffff",
          },
        });
        return {
          label: item.label,
          upiId: item.upiId,
          upiUri: uri,
          qrDataUrl: qr,
        };
      }),
    );

    const primary = upiOptions[0];

    return NextResponse.json({
      orderId,
      upiId: primary.upiId,
      payeeName,
      amountInr,
      priceLabel: preset.price ?? `₹${Math.round(preset.pricePaise / 100)}`,
      presetTitle: preset.title,
      imageSrc: preset.imageSrc,
      imageFit: preset.imageFit ?? "cover",
      upiUri: primary.upiUri,
      qrDataUrl: primary.qrDataUrl,
      upiOptions,
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to start UPI checkout right now." },
      { status: 500 },
    );
  }
}
