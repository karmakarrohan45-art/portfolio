import { NextResponse } from "next/server";
import { getOrderByToken } from "@/lib/db";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = (searchParams.get("token") ?? "").trim();

  if (!token || !/^[a-f0-9]{48}$/i.test(token)) {
    return NextResponse.json(
      { error: "Invalid order token." },
      { status: 400 },
    );
  }

  try {
    const order = await getOrderByToken(token);
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    return NextResponse.json({
      orderId: order.orderId,
      presetId: order.presetId,
      presetTitle: order.presetTitle,
      amountPaise: order.amountPaise,
      currency: order.currency,
      status: order.status,
      utr: order.utr,
      buyerContact: order.buyerContact,
      createdAt: order.createdAt,
      paidAt: order.paidAt,
      statusUrl: `/order/${order.downloadToken}`,
      downloadUrl:
        order.status === "paid" ? `/download/${order.downloadToken}` : null,
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to check order status right now." },
      { status: 500 },
    );
  }
}
