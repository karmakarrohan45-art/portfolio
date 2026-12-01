"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { site } from "@/lib/content";

export type PublicOrderStatus = {
  orderId: string;
  presetId: string;
  presetTitle: string;
  amountPaise: number;
  currency: string;
  status: string;
  utr: string | null;
  buyerContact: string | null;
  createdAt: string;
  paidAt: string | null;
  statusUrl: string;
  downloadUrl: string | null;
};

type OrderStatusClientProps = {
  token: string;
  initialOrder: PublicOrderStatus;
};

function formatInr(paise: number): string {
  const rupees = paise / 100;
  return Number.isInteger(rupees) ? `₹${rupees}` : `₹${rupees.toFixed(2)}`;
}

function formatDateIst(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function OrderStatusClient({ token, initialOrder }: OrderStatusClientProps) {
  const [order, setOrder] = useState<PublicOrderStatus>(initialOrder);
  const [checking, setChecking] = useState(false);

  const refreshStatus = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch(`/api/upi/status?token=${encodeURIComponent(token)}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as PublicOrderStatus;
      if (data.orderId) setOrder(data);
    } catch {
      // Ignore transient polling failures
    } finally {
      setChecking(false);
    }
  }, [token]);

  useEffect(() => {
    if (order.status !== "pending_approval" && order.status !== "pending_upi") {
      return;
    }
    const timer = setInterval(() => {
      void refreshStatus();
    }, 4000);
    return () => clearInterval(timer);
  }, [order.status, refreshStatus]);

  const isPaid = order.status === "paid" && Boolean(order.downloadUrl);
  const isRejected = order.status === "rejected";
  const isPendingApproval = order.status === "pending_approval";

  const whatsappDigits = site.whatsapp.replace(/\D/g, "");
  const supportMessage = `Hi, I submitted my UPI payment for ${order.presetTitle} (${formatInr(order.amountPaise)}). Order ID: ${order.orderId}${order.utr ? `, UPI Ref No: ${order.utr}` : ""}. Please verify and approve my download.`;
  const whatsappUrl = `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(supportMessage)}`;

  return (
    <div className="mx-auto max-w-xl px-6 py-16 sm:px-8">
      <div className="rounded-2xl border border-white/12 bg-ink-900 p-6 shadow-2xl sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] font-semibold tracking-[0.16em] text-aqua-300 uppercase">
            {site.name} · Order Status
          </p>
          <span className="font-mono text-xs text-mist-400">{order.orderId}</span>
        </div>

        <h1 className="mt-2 font-display text-2xl font-bold text-mist-50">
          {order.presetTitle}
        </h1>

        <div className="mt-5">
          {isPaid ? (
            <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-5 text-center">
              <p className="font-display text-lg font-bold text-emerald-200">
                Payment Approved!
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-mist-300">
                Your UPI Ref No was verified. Click below to download your preset pack.
              </p>
              <a
                href={order.downloadUrl!}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-linear-to-br from-brand-500 to-aqua-400 px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110"
              >
                Download Presets Now
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="mt-3 w-full cursor-pointer rounded-full border border-white/15 px-4 py-2 text-xs font-medium text-mist-200 transition hover:bg-white/5"
              >
                Print / Save Receipt
              </button>
            </div>
          ) : isRejected ? (
            <div className="rounded-xl border border-rose-400/35 bg-rose-500/10 p-5 text-center">
              <p className="font-display text-lg font-bold text-rose-200">
                Payment Not Verified
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-mist-300">
                The submitted UPI Ref No could not be matched with a received payment. If you already paid, message us on WhatsApp with your screenshot.
              </p>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex w-full items-center justify-center rounded-full border border-white/15 bg-white/5 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-white/10"
              >
                Contact on WhatsApp ({site.whatsapp})
              </a>
            </div>
          ) : isPendingApproval ? (
            <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-5 text-center">
              <p className="font-display text-lg font-bold text-amber-200">
                Verifying Payment…
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-mist-300">
                Your UPI Ref No has been submitted and is waiting for seller verification. This page checks automatically every few seconds and unlocks your download once approved.
              </p>
              <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={() => void refreshStatus()}
                  disabled={checking}
                  className="flex-1 cursor-pointer rounded-full border border-white/15 bg-ink-950/70 px-4 py-2 text-xs font-semibold text-mist-100 transition hover:border-brand-400 disabled:opacity-60"
                >
                  {checking ? "Checking…" : "Check Status Now"}
                </button>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 rounded-full bg-brand-500/20 px-4 py-2 text-center text-xs font-semibold text-mist-50 transition hover:bg-brand-500/30"
                >
                  Ping on WhatsApp
                </a>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-ink-950/70 p-5 text-center">
              <p className="font-display text-base font-semibold text-mist-100">
                Awaiting UPI Ref No Submission
              </p>
              <p className="mt-1.5 text-xs text-mist-400">
                Complete your UPI payment and enter your Ref No on the presets checkout modal.
              </p>
            </div>
          )}
        </div>

        <dl className="mt-6 grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-ink-950/60 p-4 text-xs">
          <div>
            <dt className="text-mist-500">Amount</dt>
            <dd className="mt-0.5 font-semibold text-mist-100">
              {formatInr(order.amountPaise)}
            </dd>
          </div>
          <div>
            <dt className="text-mist-500">UPI Ref No</dt>
            <dd className="mt-0.5 font-mono text-mist-100">{order.utr ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-mist-500">Created</dt>
            <dd className="mt-0.5 text-mist-300">{formatDateIst(order.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-mist-500">Approved At</dt>
            <dd className="mt-0.5 text-mist-300">{formatDateIst(order.paidAt)}</dd>
          </div>
        </dl>

        <div className="mt-6 text-center">
          <Link
            href="/#presets"
            className="text-xs font-semibold text-brand-400 hover:text-aqua-300"
          >
            &larr; Back to Editing Presets
          </Link>
        </div>
      </div>
    </div>
  );
}
