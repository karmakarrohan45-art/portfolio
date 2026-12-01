import Link from "next/link";
import type { Metadata } from "next";
import { OrderStatusClient } from "@/components/order-status-client";
import { getOrderByToken } from "@/lib/db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Order Status",
  robots: { index: false, follow: false },
};

export default async function OrderStatusPage(props: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await props.params;
  const isValidToken = Boolean(token && /^[a-f0-9]{48}$/i.test(token));
  const order = isValidToken ? await getOrderByToken(token) : null;

  if (!order) {
    return (
      <main className="grid min-h-screen place-items-center bg-ink-950 px-6 text-mist-100">
        <div className="w-full max-w-md rounded-2xl border border-white/12 bg-ink-900 p-7 text-center">
          <h1 className="font-display text-xl font-bold text-mist-50">
            Order Not Found
          </h1>
          <p className="mt-2 text-sm text-mist-400">
            This order link is invalid or expired.
          </p>
          <Link
            href="/#presets"
            className="mt-5 inline-flex rounded-full bg-brand-500 px-5 py-2.5 text-xs font-semibold text-white hover:brightness-110"
          >
            Back to Presets
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-ink-950 text-mist-100">
      <OrderStatusClient
        token={token}
        initialOrder={{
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
        }}
      />
    </main>
  );
}
