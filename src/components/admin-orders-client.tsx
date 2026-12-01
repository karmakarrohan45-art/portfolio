"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { OrderRecord } from "@/lib/db";

type AdminOrdersClientProps = {
  initialAuthenticated: boolean;
  initialOrders: OrderRecord[];
};

type FilterTab = "pending_approval" | "paid" | "rejected" | "pending_upi" | "all";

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

function buildContactHref(contact: string | null, order: OrderRecord): string | null {
  if (!contact) return null;
  const trimmed = contact.trim();
  if (!trimmed) return null;
  if (trimmed.includes("@")) {
    return `mailto:${trimmed}?subject=${encodeURIComponent(
      `Your ${order.presetTitle} Order (${order.orderId})`,
    )}`;
  }
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length >= 10) {
    const normalized = digits.length === 10 ? `91${digits}` : digits;
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://portfolio-gene24.vercel.app";
    const text =
      order.status === "paid"
        ? `Hi! Your payment for ${order.presetTitle} (Order ${order.orderId}, Ref ${order.utr ?? ""}) is approved. Download here: ${origin}/order/${order.downloadToken}`
        : `Hi! Checking your ${order.presetTitle} order (${order.orderId}, Ref ${order.utr ?? ""}).`;
    return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
  }
  return null;
}

function StatusBadge({ status }: { status: string }) {
  if (status === "paid") {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
        Approved · Paid
      </span>
    );
  }
  if (status === "pending_approval") {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
        Pending Approval
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span className="inline-flex items-center rounded-full border border-rose-400/35 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300">
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[11px] font-semibold text-mist-300">
      Awaiting Ref No
    </span>
  );
}

export function AdminOrdersClient({
  initialAuthenticated,
  initialOrders,
}: AdminOrdersClientProps) {
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [orders, setOrders] = useState<OrderRecord[]>(initialOrders);
  const [filter, setFilter] = useState<FilterTab>("pending_approval");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [actionOrderId, setActionOrderId] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchOrders = useCallback(async () => {
    setLoadingOrders(true);
    setBannerError(null);
    try {
      const res = await fetch("/api/admin/orders", { cache: "no-store" });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      const data = (await res.json()) as { orders?: OrderRecord[]; error?: string };
      if (!res.ok || !data.orders) {
        setBannerError(data.error ?? "Unable to load orders.");
        return;
      }
      setOrders(data.orders);
    } catch {
      setBannerError("Network error while loading orders.");
    } finally {
      setLoadingOrders(false);
    }
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    const interval = setInterval(() => {
      void fetchOrders();
    }, 10000);
    return () => clearInterval(interval);
  }, [authenticated, fetchOrders]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loggingIn) return;
    setLoggingIn(true);
    setAuthError(null);

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setAuthError(data.error ?? "Invalid password.");
        return;
      }
      setPassword("");
      setAuthenticated(true);
      await fetchOrders();
    } catch {
      setAuthError("Network error while signing in.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/logout", { method: "POST" }).catch(() => {});
    setAuthenticated(false);
    setOrders([]);
  };

  const handleDecision = async (orderId: string, decision: "approve" | "reject") => {
    if (actionOrderId) return;
    setActionOrderId(orderId);
    setBannerError(null);

    try {
      const res = await fetch("/api/admin/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, decision }),
      });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      const data = (await res.json()) as { order?: OrderRecord; error?: string };
      if (!res.ok || !data.order) {
        setBannerError(data.error ?? "Unable to update order.");
        return;
      }

      setOrders((prev) =>
        prev.map((item) => (item.orderId === orderId ? data.order! : item)),
      );
    } catch {
      setBannerError("Network error while updating order.");
    } finally {
      setActionOrderId(null);
    }
  };

  const counts = useMemo(() => {
    const map = {
      pending_approval: 0,
      paid: 0,
      rejected: 0,
      pending_upi: 0,
      all: orders.length,
    };
    for (const order of orders) {
      if (order.status === "pending_approval") map.pending_approval += 1;
      else if (order.status === "paid") map.paid += 1;
      else if (order.status === "rejected") map.rejected += 1;
      else map.pending_upi += 1;
    }
    return map;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    if (filter === "all") return orders;
    if (filter === "pending_upi") {
      return orders.filter(
        (o) => o.status !== "pending_approval" && o.status !== "paid" && o.status !== "rejected",
      );
    }
    return orders.filter((o) => o.status === filter);
  }, [orders, filter]);

  if (!authenticated) {
    return (
      <div className="mx-auto flex min-h-[75vh] max-w-md items-center px-6 py-16">
        <div className="w-full rounded-2xl border border-white/12 bg-ink-900 p-7 shadow-2xl">
          <p className="text-[11px] font-semibold tracking-[0.16em] text-aqua-300 uppercase">
            Gene Academy Admin
          </p>
          <h1 className="mt-2 font-display text-2xl font-bold text-mist-50">
            Verify UPI Orders
          </h1>
          <p className="mt-2 text-sm text-mist-400">
            Sign in with your admin password to review submitted UPI Ref Nos and unlock downloads.
          </p>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-medium text-mist-300"
              >
                Admin Password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter ADMIN_PASSWORD"
                className="mt-1.5 w-full rounded-lg border border-white/12 bg-ink-950 px-3.5 py-2.5 text-sm text-mist-100 placeholder:text-mist-500 focus:border-brand-400 focus:outline-none"
              />
            </div>

            {authError ? (
              <p role="alert" className="text-xs text-amber-300">
                {authError}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full cursor-pointer rounded-full bg-linear-to-br from-brand-500 to-aqua-400 px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-wait disabled:opacity-70"
            >
              {loggingIn ? "Signing in…" : "Open Admin Dashboard"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const tabs: Array<{ key: FilterTab; label: string; count: number }> = [
    { key: "pending_approval", label: "Pending Approval", count: counts.pending_approval },
    { key: "paid", label: "Approved", count: counts.paid },
    { key: "rejected", label: "Rejected", count: counts.rejected },
    { key: "pending_upi", label: "Awaiting Ref", count: counts.pending_upi },
    { key: "all", label: "All", count: counts.all },
  ];

  return (
    <div className="mx-auto max-w-5xl px-6 py-10 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-aqua-300 uppercase">
            Gene Academy · Order Verification
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-mist-50 sm:text-3xl">
            UPI Payment Approvals
          </h1>
          <p className="mt-1 text-xs text-mist-400">
            Check GPay / Paytm on your phone, then click Approve to unlock the buyer&apos;s download.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void fetchOrders()}
            disabled={loadingOrders}
            className="cursor-pointer rounded-full border border-white/15 bg-ink-800 px-4 py-2 text-xs font-semibold text-mist-100 transition hover:border-brand-400 disabled:opacity-60"
          >
            {loadingOrders ? "Refreshing…" : "Refresh"}
          </button>
          <Link
            href="/"
            className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-mist-300 transition hover:text-white"
          >
            View Site
          </Link>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="cursor-pointer rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-mist-300 transition hover:border-rose-400/50 hover:text-rose-200"
          >
            Sign Out
          </button>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {tabs.map((tab) => {
          const active = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? "border-brand-400 bg-brand-500/20 text-white"
                  : "border-white/10 bg-ink-800 text-mist-400 hover:text-mist-100"
              }`}
            >
              {tab.label} ({tab.count})
            </button>
          );
        })}
      </div>

      {bannerError ? (
        <p role="alert" className="mt-4 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          {bannerError}
        </p>
      ) : null}

      <div className="mt-6 space-y-4">
        {filteredOrders.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-ink-800/70 p-8 text-center text-sm text-mist-400">
            No orders in this tab right now.
          </div>
        ) : (
          filteredOrders.map((order) => {
            const busy = actionOrderId === order.orderId;
            const contactHref = buildContactHref(order.buyerContact, order);

            return (
              <article
                key={order.orderId}
                className="rounded-2xl border border-white/10 bg-ink-800 p-5 shadow-lg"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <StatusBadge status={order.status} />
                      <span className="font-mono text-xs text-mist-400">
                        {order.orderId}
                      </span>
                      <span className="text-xs text-mist-500">·</span>
                      <span className="text-xs text-mist-400">
                        {formatDateIst(order.createdAt)}
                      </span>
                    </div>
                    <h2 className="font-display text-lg font-semibold text-mist-50">
                      {order.presetTitle}{" "}
                      <span className="text-aqua-300">{formatInr(order.amountPaise)}</span>
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {order.status !== "paid" ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDecision(order.orderId, "approve")}
                        className="cursor-pointer rounded-full bg-emerald-500 px-4 py-2 text-xs font-semibold text-ink-950 transition hover:bg-emerald-400 disabled:cursor-wait disabled:opacity-60"
                      >
                        {busy ? "Saving…" : "Approve & Unlock"}
                      </button>
                    ) : null}

                    {order.status !== "rejected" ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDecision(order.orderId, "reject")}
                        className="cursor-pointer rounded-full border border-rose-400/40 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:cursor-wait disabled:opacity-60"
                      >
                        Reject
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="mt-4 grid gap-3 rounded-xl border border-white/8 bg-ink-950/60 p-3.5 text-xs sm:grid-cols-3">
                  <div>
                    <p className="text-mist-500">UPI Ref No / UTR</p>
                    <div className="mt-1 flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-mist-100">
                        {order.utr ?? "—"}
                      </span>
                      {order.utr ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(order.utr!).catch(() => {});
                            setCopiedId(order.orderId);
                            setTimeout(() => setCopiedId(null), 1500);
                          }}
                          className="cursor-pointer rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-mist-200 hover:bg-white/20"
                        >
                          {copiedId === order.orderId ? "Copied" : "Copy"}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <div>
                    <p className="text-mist-500">Buyer WhatsApp / Email</p>
                    <p className="mt-1 truncate text-mist-200">
                      {order.buyerContact ? (
                        contactHref ? (
                          <a
                            href={contactHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-aqua-300 underline decoration-aqua-400/40 hover:text-aqua-200"
                          >
                            {order.buyerContact}
                          </a>
                        ) : (
                          order.buyerContact
                        )
                      ) : (
                        "—"
                      )}
                    </p>
                  </div>

                  <div>
                    <p className="text-mist-500">Order Link &amp; Downloads</p>
                    <p className="mt-1 text-mist-300">
                      <Link
                        href={`/order/${order.downloadToken}`}
                        target="_blank"
                        className="text-brand-400 underline decoration-brand-400/40 hover:text-aqua-300"
                      >
                        Open status page
                      </Link>{" "}
                      · Downloads: {order.downloadCount}
                    </p>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
