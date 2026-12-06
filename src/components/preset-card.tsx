"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { type EditingPreset } from "@/lib/content";
import {
  UpiCheckoutModal,
  type SubmittedUpiOrder,
  type UpiOrderSession,
  type UpiPaymentOption,
} from "./upi-checkout-modal";

type PresetCardProps = {
  preset: EditingPreset;
  featured?: boolean;
  onWatch?: (preset: EditingPreset, duration?: string) => void;
};

function PresetIcon({ visual = "bundle" }: { visual?: EditingPreset["visual"] }) {
  if (visual === "color") {
    return (
      <svg
        viewBox="0 0 24 24"
        className="size-7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="8.5" r="3.5" />
        <circle cx="8.5" cy="14.5" r="3.5" />
        <circle cx="15.5" cy="14.5" r="3.5" />
      </svg>
    );
  }

  if (visual === "motion") {
    return (
      <svg
        viewBox="0 0 24 24"
        className="size-7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M4 17l5-5 4 4 7-9" />
        <circle cx="9" cy="12" r="1.5" fill="currentColor" />
        <circle cx="13" cy="16" r="1.5" fill="currentColor" />
        <circle cx="20" cy="7" r="1.5" fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      className="size-7"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3l8 4.5-8 4.5-8-4.5L12 3z" />
      <path d="M4 12l8 4.5 8-4.5" />
      <path d="M4 16.5L12 21l8-4.5" />
    </svg>
  );
}

export function PresetCard({ preset, featured = false, onWatch }: PresetCardProps) {
  const cardRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [autoStarted, setAutoStarted] = useState(false);
  const [durationLabel, setDurationLabel] = useState<string | undefined>(undefined);
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [upiSession, setUpiSession] = useState<UpiOrderSession | null>(null);
  const [submittedOrder, setSubmittedOrder] = useState<SubmittedUpiOrder | null>(null);

  const storageKey = `ga_preset_order_${preset.id}`;

  const persistOrder = useCallback(
    (order: SubmittedUpiOrder | null) => {
      if (typeof window === "undefined") return;
      try {
        if (!order || order.status === "rejected") {
          window.localStorage.removeItem(storageKey);
        } else {
          window.localStorage.setItem(storageKey, JSON.stringify(order));
        }
      } catch {
        // Ignore storage quota errors
      }
    },
    [storageKey],
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    let savedToken: string | null = null;
    let savedOrder: SubmittedUpiOrder | null = null;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SubmittedUpiOrder>;
        if (parsed.token && parsed.orderId && parsed.utr && parsed.statusUrl) {
          savedToken = parsed.token;
          savedOrder = {
            token: parsed.token,
            orderId: parsed.orderId,
            utr: parsed.utr,
            status: parsed.status ?? "pending_approval",
            statusUrl: parsed.statusUrl,
            downloadUrl: parsed.downloadUrl ?? null,
          };
        }
      }
    } catch {
      savedToken = null;
    }

    if (!savedToken || !savedOrder) return;

    let cancelled = false;
    const syncOrderStatus = async () => {
      try {
        const res = await fetch(
          `/api/upi/status?token=${encodeURIComponent(savedToken!)}`,
          { cache: "no-store" },
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          status?: string;
          orderId?: string;
          utr?: string | null;
          statusUrl?: string;
          downloadUrl?: string | null;
        };
        if (!data.status || cancelled) return;

        if (data.status === "rejected") {
          persistOrder(null);
          setSubmittedOrder(null);
          setCheckoutError(
            "Previous UPI Ref No could not be verified. Please check your Ref No or contact support.",
          );
          return;
        }

        const nextOrder: SubmittedUpiOrder = {
          token: savedToken!,
          orderId: data.orderId ?? savedOrder!.orderId,
          utr: data.utr ?? savedOrder!.utr,
          status: data.status,
          statusUrl: data.statusUrl ?? savedOrder!.statusUrl,
          downloadUrl: data.downloadUrl ?? null,
        };
        persistOrder(nextOrder);
        setSubmittedOrder(nextOrder);
      } catch {
        if (!cancelled && savedOrder) {
          setSubmittedOrder(savedOrder);
        }
      }
    };

    void syncOrderStatus();
    return () => {
      cancelled = true;
    };
  }, [storageKey, persistOrder]);

  useEffect(() => {
    if (!submittedOrder || submittedOrder.status !== "pending_approval") return;

    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/upi/status?token=${encodeURIComponent(submittedOrder.token)}`,
          { cache: "no-store" },
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          status?: string;
          statusUrl?: string;
          downloadUrl?: string | null;
        };
        if (!data.status || data.status === submittedOrder.status || cancelled) {
          return;
        }

        if (data.status === "rejected") {
          persistOrder(null);
          setSubmittedOrder(null);
          setCheckoutError(
            "UPI Ref No verification was rejected. Please recheck your Ref No or try again.",
          );
          return;
        }

        const nextOrder: SubmittedUpiOrder = {
          ...submittedOrder,
          status: data.status,
          statusUrl: data.statusUrl ?? submittedOrder.statusUrl,
          downloadUrl: data.downloadUrl ?? null,
        };
        persistOrder(nextOrder);
        setSubmittedOrder(nextOrder);
      } catch {
        // Ignore transient polling failures
      }
    }, 5000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [submittedOrder, persistOrder]);

  const purchasedUrl =
    submittedOrder?.status === "paid" ? submittedOrder.downloadUrl : null;
  const confirmedUtr =
    submittedOrder?.status === "paid" ? submittedOrder.utr : null;
  const pendingApprovalOrder =
    submittedOrder?.status === "pending_approval" ? submittedOrder : null;

  const startPreview = useCallback(() => {
    setHovered(true);
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    video.currentTime = 0;
    void video.play().catch(() => {});
  }, []);

  const stopPreview = useCallback(() => {
    setHovered(false);
    if (autoStarted) return;
    const video = videoRef.current;
    if (!video) return;
    video.pause();
  }, [autoStarted]);

  useEffect(() => {
    if (!preset.autoPreviewDelayMs || !preset.previewSrc || failed) return;
    const delayMs = preset.autoPreviewDelayMs;
    const el = cardRef.current;

    const triggerAutoStart = () => {
      const video = videoRef.current;
      if (video && video.readyState >= 2) {
        setReady(true);
      }
      setAutoStarted(true);
    };

    if (!el || typeof IntersectionObserver === "undefined") {
      const fallbackTimer = setTimeout(triggerAutoStart, delayMs);
      return () => clearTimeout(fallbackTimer);
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !timer) {
          timer = setTimeout(triggerAutoStart, delayMs);
          observer.disconnect();
        }
      },
      { threshold: 0.35 },
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [preset.autoPreviewDelayMs, preset.previewSrc, failed]);

  useEffect(() => {
    if (!autoStarted || !ready || failed) return;
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    video.currentTime = 0;
    void video.play().catch(() => {});
  }, [autoStarted, ready, failed]);

  const canHover = useCallback(
    () => typeof window !== "undefined" && window.matchMedia("(hover: hover)").matches,
    [],
  );

  const handleBuy = useCallback(async () => {
    if (checkingOut) return;
    setCheckingOut(true);
    setCheckoutError(null);

    try {
      const orderResponse = await fetch("/api/upi/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ presetId: preset.id }),
      });

      const orderData = (await orderResponse.json()) as {
        orderId?: string;
        upiId?: string;
        payeeName?: string;
        amountInr?: string;
        priceLabel?: string;
        presetTitle?: string;
        imageSrc?: string;
        imageFit?: "cover" | "contain";
        upiUri?: string;
        qrDataUrl?: string;
        upiOptions?: UpiPaymentOption[];
        error?: string;
      };

      if (
        !orderResponse.ok ||
        !orderData.orderId ||
        !orderData.upiId ||
        !orderData.payeeName ||
        !orderData.amountInr ||
        !orderData.priceLabel ||
        !orderData.presetTitle ||
        !orderData.upiUri ||
        !orderData.qrDataUrl
      ) {
        setCheckoutError(orderData.error ?? "Unable to start UPI checkout.");
        return;
      }

      setUpiSession({
        presetId: preset.id,
        orderId: orderData.orderId,
        upiId: orderData.upiId,
        payeeName: orderData.payeeName,
        amountInr: orderData.amountInr,
        priceLabel: orderData.priceLabel,
        presetTitle: orderData.presetTitle,
        imageSrc: orderData.imageSrc ?? preset.imageSrc,
        imageFit: orderData.imageFit ?? preset.imageFit,
        upiUri: orderData.upiUri,
        qrDataUrl: orderData.qrDataUrl,
        upiOptions: orderData.upiOptions,
      });
    } catch {
      setCheckoutError("Network error while starting UPI checkout. Please try again.");
    } finally {
      setCheckingOut(false);
    }
  }, [checkingOut, preset.id, preset.imageFit, preset.imageSrc]);

  const handleWatch = useCallback(() => {
    if (!preset.previewSrc || !onWatch) return;
    stopPreview();
    onWatch(preset, durationLabel);
  }, [durationLabel, onWatch, preset, stopPreview]);

  const showVideo = (hovered || autoStarted) && ready && !failed;
  const canWatchVideo = Boolean(preset.previewSrc && onWatch && !failed);

  return (
    <>
    <article
      ref={cardRef}
      className={`group overflow-hidden rounded-card border border-white/10 bg-ink-800 transition duration-300 hover:-translate-y-1.5 hover:border-brand-500/60 hover:shadow-[0_24px_60px_rgba(0,0,0,0.55)] ${
        featured ? "grid md:grid-cols-[1.1fr_1fr]" : "flex h-full flex-col"
      }`}
    >
      <button
        type="button"
        onClick={canWatchVideo ? handleWatch : handleBuy}
        disabled={!canWatchVideo && checkingOut}
        onMouseEnter={() => {
          if (!preset.previewSrc || !canHover()) return;
          startPreview();
        }}
        onMouseLeave={() => {
          if (!preset.previewSrc) return;
          stopPreview();
        }}
        aria-label={
          canWatchVideo
            ? `Watch ${preset.title}`
            : `Buy ${preset.title} via UPI`
        }
        className={`relative block w-full cursor-pointer overflow-hidden text-left disabled:cursor-wait ${
          preset.imageFit === "contain" ? "bg-[#121216]" : "card-surface"
        } ${
          featured ? "aspect-video md:aspect-auto md:min-h-72" : "aspect-video"
        }`}
      >
        {preset.previewSrc && !failed ? (
          <video
            ref={videoRef}
            className={`relative z-[1] size-full object-cover transition-opacity duration-700 ${
              showVideo ? "opacity-100" : "opacity-0"
            }`}
            src={preset.previewSrc}
            poster={preset.imageSrc}
            preload="auto"
            playsInline
            muted
            loop
            onLoadedMetadata={(e) => {
              const secs = e.currentTarget.duration;
              if (Number.isFinite(secs) && secs > 0) {
                const total = Math.round(secs);
                const mins = Math.floor(total / 60);
                const rem = total % 60;
                setDurationLabel(`${mins}:${String(rem).padStart(2, "0")}`);
              }
            }}
            onLoadedData={() => setReady(true)}
            onCanPlay={() => setReady(true)}
            onError={() => setFailed(true)}
          />
        ) : null}

        {preset.imageSrc && !imageFailed ? (
          <Image
            src={preset.imageSrc}
            alt={preset.title}
            fill
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className={`pointer-events-none z-[2] transition-all duration-700 ${
              preset.imageFit === "contain"
                ? "object-contain px-4 pt-9 pb-3 group-hover:scale-[1.03]"
                : "object-cover group-hover:scale-105"
            } ${
              showVideo ? "opacity-0" : "opacity-100"
            }`}
            onError={() => setImageFailed(true)}
          />
        ) : !preset.previewSrc || failed ? (
          <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
            <div className="flex flex-col items-center gap-3 text-center">
              <span className="grid size-16 place-items-center rounded-2xl border border-white/15 bg-ink-950/60 text-brand-400 shadow-lg backdrop-blur-md transition duration-300 group-hover:scale-105 group-hover:border-aqua-400/50 group-hover:text-aqua-300">
                <PresetIcon visual={preset.visual} />
              </span>
              <span className="rounded-full border border-white/12 bg-black/45 px-3 py-1 text-xs font-medium text-mist-200 backdrop-blur-sm">
                {preset.badge}
              </span>
            </div>
          </div>
        ) : null}

        <span className="pointer-events-none absolute top-3 left-3 z-10 max-w-[calc(100%-1.5rem)] truncate rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[11px] font-medium tracking-wide text-mist-200 uppercase backdrop-blur-sm">
          {preset.software}
        </span>

        {!preset.imageSrc && !preset.previewSrc ? (
          <span className="pointer-events-none absolute right-3 bottom-3 z-10 rounded-full bg-black/65 px-2.5 py-1 text-xs font-semibold backdrop-blur-sm">
            {preset.price ?? preset.format}
          </span>
        ) : null}
      </button>

      <div className={`flex flex-1 flex-col gap-3 p-6 ${featured ? "sm:p-8" : ""}`}>
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="font-display text-lg font-semibold text-mist-50">
            {preset.title}
          </h3>
          <span className="shrink-0 text-xs font-semibold text-aqua-300">
            {preset.price ?? preset.badge}
          </span>
        </div>

        <p className="text-sm leading-relaxed text-mist-400">{preset.description}</p>

        <ul className="mt-auto flex flex-wrap gap-2 pt-1">
          {preset.tags.map((tag) => (
            <li
              key={tag}
              className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-mist-400"
            >
              {tag}
            </li>
          ))}
        </ul>

        {canWatchVideo ? (
          <div className="flex items-center gap-3 pt-1 text-xs text-mist-500">
            <span>{preset.resolution ?? "1920×1080"}</span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={handleWatch}
              className="cursor-pointer font-semibold text-brand-400 transition-colors hover:text-aqua-300"
            >
              {durationLabel ? `Watch ${durationLabel}` : "Watch"}
            </button>
          </div>
        ) : null}

        {purchasedUrl ? (
          <p role="status" className="text-xs leading-relaxed text-emerald-300">
            Payment approved{confirmedUtr ? ` (Ref: ${confirmedUtr})` : ""}. Your download is ready.
          </p>
        ) : pendingApprovalOrder ? (
          <p role="status" className="text-xs leading-relaxed text-amber-200">
            Verifying UPI Ref No ({pendingApprovalOrder.utr}). Download unlocks automatically once approved.
          </p>
        ) : null}

        {checkoutError ? (
          <p role="alert" className="text-xs leading-relaxed text-amber-300">
            {checkoutError}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <span className="text-xs text-mist-500">{preset.format}</span>
          {purchasedUrl ? (
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={purchasedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-linear-to-br from-brand-500 to-aqua-400 px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110"
              >
                {preset.downloadLabel ?? "Download Presets"}
                <svg
                  viewBox="0 0 24 24"
                  className="size-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M7 17L17 7M9 7h8v8" />
                </svg>
              </a>
            </div>
          ) : pendingApprovalOrder ? (
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={pendingApprovalOrder.statusUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/25"
              >
                Verifying… Check Status
              </a>
              <button
                type="button"
                onClick={handleBuy}
                disabled={checkingOut}
                className="cursor-pointer rounded-full border border-white/12 px-3 py-2 text-[11px] font-medium text-mist-300 transition hover:border-brand-400 hover:text-white"
              >
                New Order
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleBuy}
              disabled={checkingOut}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-linear-to-br from-brand-500 to-aqua-400 px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:cursor-wait disabled:opacity-70"
            >
              {checkingOut ? "Downloading…" : "DOWNLOAD"}
              <svg
                viewBox="0 0 24 24"
                className="size-3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M7 17L17 7M9 7h8v8" />
              </svg>
            </button>
          )}
        </div>
      </div>
    </article>

    <UpiCheckoutModal
      session={upiSession}
      onClose={() => setUpiSession(null)}
      onSubmitted={(order) => {
        persistOrder(order);
        setSubmittedOrder(order);
      }}
      onStatusUpdate={(order) => {
        if (order.status === "rejected") {
          persistOrder(null);
          setSubmittedOrder(null);
          setCheckoutError(
            "Previous UPI Ref No could not be verified. Please double-check your Ref No.",
          );
          return;
        }
        persistOrder(order);
        setSubmittedOrder(order);
      }}
    />
    </>
  );
}
