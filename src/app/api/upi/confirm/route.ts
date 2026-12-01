import { NextResponse } from "next/server";
import { presets } from "@/lib/content";
import { confirmUpiOrderPayment, UpiOrderError } from "@/lib/db";

type ConfirmUpiBody = {
  presetId?: string;
  orderId?: string;
  utr?: string;
  buyerContact?: string;
};

export async function POST(request: Request) {
  let body: ConfirmUpiBody;

  try {
    body = (await request.json()) as ConfirmUpiBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 },
    );
  }

  const preset = presets.find((item) => item.id === body.presetId);
  if (!preset) {
    return NextResponse.json(
      { error: "Unknown preset pack." },
      { status: 400 },
    );
  }

  const orderId = (body.orderId ?? "").trim();
  const utr = (body.utr ?? "").trim().replace(/\s+/g, "");
  const buyerContact = (body.buyerContact ?? "").trim();

  if (!orderId) {
    return NextResponse.json(
      { error: "Missing order ID." },
      { status: 400 },
    );
  }

  if (!/^[A-Za-z0-9]{10,24}$/.test(utr)) {
    return NextResponse.json(
      {
        error:
          "Please enter your valid 12-digit UPI UTR / Transaction Reference number.",
      },
      { status: 400 },
    );
  }

  try {
    const result = await confirmUpiOrderPayment({
      orderId,
      presetId: preset.id,
      utr,
      buyerContact: buyerContact || undefined,
    });

    return NextResponse.json({
      submitted: true,
      verified: result.status === "paid",
      status: result.status,
      orderId,
      utr,
      token: result.downloadToken,
      statusUrl: `/order/${result.downloadToken}`,
      downloadUrl:
        result.status === "paid" ? `/download/${result.downloadToken}` : null,
    });
  } catch (error) {
    if (error instanceof UpiOrderError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }

    return NextResponse.json(
      { error: "Unable to confirm UPI payment right now." },
      { status: 500 },
    );
  }
}
