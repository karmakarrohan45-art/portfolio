"use client";

import { useEffect, useState } from "react";

export type UpiPaymentOption = {
  label: string;
  upiId: string;
  upiUri: string;
  qrDataUrl: string;
};

export type UpiOrderSession = {
  presetId: string;
  orderId: string;
  upiId: string;
  payeeName: string;
  amountInr: string;
  priceLabel: string;
  presetTitle: string;
  upiUri: string;
  qrDataUrl: string;
  upiOptions?: UpiPaymentOption[];
};

type UpiCheckoutModalProps = {
  session: UpiOrderSession | null;
  onClose: () => void;
  onSuccess: (downloadUrl: string, utr: string) => void;
};

export function UpiCheckoutModal({
  session,
  onClose,
  onSuccess,
}: UpiCheckoutModalProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [utr, setUtr] = useState("");
  const [buyerContact, setBuyerContact] = useState("");
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    setSelectedIndex(0);
    setUtr("");
    setBuyerContact("");
    setError(null);
    setCopied(false);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKey);
    };
  }, [session, onClose]);

  if (!session) return null;

  const options: UpiPaymentOption[] =
    session.upiOptions && session.upiOptions.length > 0
      ? session.upiOptions
      : [
          {
            label: "UPI",
            upiId: session.upiId,
            upiUri: session.upiUri,
            qrDataUrl: session.qrDataUrl,
          },
        ];
  const activeOption = options[selectedIndex] ?? options[0];

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(activeOption.upiId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/upi/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          presetId: session.presetId,
          orderId: session.orderId,
          utr,
          buyerContact,
        }),
      });

      const data = (await response.json()) as {
        verified?: boolean;
        utr?: string;
        downloadUrl?: string;
        error?: string;
      };

      if (!response.ok || !data.verified || !data.downloadUrl) {
        setError(data.error ?? "Unable to confirm UPI payment.");
        return;
      }

      onSuccess(data.downloadUrl, data.utr ?? utr);
    } catch {
      setError("Network error while confirming payment. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Pay ${session.priceLabel} via UPI`}
      className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/12 bg-ink-900 p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close UPI checkout"
          className="absolute top-4 right-4 grid size-9 cursor-pointer place-items-center rounded-full border border-white/10 text-lg text-mist-300 transition hover:bg-white/10 hover:text-white"
        >
          &times;
        </button>

        <p className="text-[11px] font-semibold tracking-[0.16em] text-aqua-300 uppercase">
          UPI Instant Checkout
        </p>
        <h3 className="mt-1 font-display text-xl font-bold text-mist-50">
          {session.presetTitle}
        </h3>
        <p className="mt-1 text-sm text-mist-400">
          Amount:{" "}
          <span className="font-semibold text-mist-100">
            {session.priceLabel}
          </span>{" "}
          · Order <span className="font-mono text-xs">{session.orderId}</span>
        </p>

        {options.length > 1 ? (
          <div
            role="tablist"
            aria-label="Choose UPI ID"
            className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-ink-950/70 p-1"
          >
            {options.map((opt, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={opt.upiId}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSelectedIndex(idx);
                    setCopied(false);
                  }}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-brand-500 text-white shadow-sm"
                      : "text-mist-300 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="mt-4 flex flex-col items-center rounded-xl border border-white/10 bg-ink-950/70 p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={activeOption.qrDataUrl}
            alt={`UPI QR code for ${session.presetTitle}`}
            width={200}
            height={200}
            className="size-48 rounded-lg bg-white p-1.5"
          />
          <p className="mt-3 text-xs text-mist-400">
            Scan with GPay, PhonePe, Paytm, or BHIM
          </p>

          <div className="mt-3 flex w-full items-center justify-between gap-2 rounded-lg border border-white/10 bg-ink-800 px-3 py-2">
            <span className="truncate font-mono text-xs text-mist-200">
              {activeOption.upiId}
            </span>
            <button
              type="button"
              onClick={handleCopyUpi}
              className="shrink-0 cursor-pointer rounded-md bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-mist-100 transition hover:bg-white/20"
            >
              {copied ? "Copied" : "Copy UPI ID"}
            </button>
          </div>

          <a
            href={activeOption.upiUri}
            className="mt-3 inline-flex w-full items-center justify-center rounded-full border border-brand-400/50 bg-brand-500/15 px-4 py-2 text-xs font-semibold text-mist-50 transition hover:bg-brand-500/25"
          >
            Open UPI App on Mobile
          </a>
        </div>

        <form onSubmit={handleConfirm} className="mt-5 space-y-3">
          <div>
            <label
              htmlFor={`utr-${session.orderId}`}
              className="block text-xs font-medium text-mist-300"
            >
              Enter 12-digit UPI UTR / Transaction ID after paying
            </label>
            <input
              id={`utr-${session.orderId}`}
              type="text"
              required
              value={utr}
              onChange={(e) => setUtr(e.target.value)}
              placeholder="e.g. 432198765432"
              className="mt-1.5 w-full rounded-lg border border-white/12 bg-ink-950 px-3 py-2 text-sm text-mist-100 placeholder:text-mist-500 focus:border-brand-400 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor={`contact-${session.orderId}`}
              className="block text-xs font-medium text-mist-400"
            >
              Email or WhatsApp (optional, for order receipt)
            </label>
            <input
              id={`contact-${session.orderId}`}
              type="text"
              value={buyerContact}
              onChange={(e) => setBuyerContact(e.target.value)}
              placeholder="you@example.com or +91..."
              className="mt-1.5 w-full rounded-lg border border-white/12 bg-ink-950 px-3 py-2 text-sm text-mist-100 placeholder:text-mist-500 focus:border-brand-400 focus:outline-none"
            />
          </div>

          {error ? (
            <p role="alert" className="text-xs text-amber-300">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="w-full cursor-pointer rounded-full bg-linear-to-br from-brand-500 to-aqua-400 px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-wait disabled:opacity-70"
          >
            {submitting ? "Verifying payment…" : "I've Paid · Unlock Download"}
          </button>
        </form>
      </div>
    </div>
  );
}
