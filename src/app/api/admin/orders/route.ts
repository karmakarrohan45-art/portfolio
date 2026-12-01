import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { listOrders, reviewOrder, UpiOrderError } from "@/lib/db";

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const orders = await listOrders(100);
    return NextResponse.json({ orders });
  } catch {
    return NextResponse.json(
      { error: "Failed to load orders from database." },
      { status: 500 },
    );
  }
}

type ReviewBody = {
  orderId?: string;
  decision?: "approve" | "reject";
};

export async function POST(request: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let body: ReviewBody;
  try {
    body = (await request.json()) as ReviewBody;
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const orderId = (body.orderId ?? "").trim();
  const decision = body.decision;

  if (!orderId || (decision !== "approve" && decision !== "reject")) {
    return NextResponse.json(
      { error: "Provide a valid orderId and decision ('approve' or 'reject')." },
      { status: 400 },
    );
  }

  try {
    const order = await reviewOrder({ orderId, decision });
    return NextResponse.json({ order });
  } catch (error) {
    if (error instanceof UpiOrderError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }

    return NextResponse.json(
      { error: "Unable to update order right now." },
      { status: 500 },
    );
  }
}
