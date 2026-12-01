import type { Metadata } from "next";
import { AdminOrdersClient } from "@/components/admin-orders-client";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { listOrders } from "@/lib/db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Orders",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const authenticated = await isAdminAuthenticated();
  const initialOrders = authenticated ? await listOrders(100) : [];

  return (
    <main className="min-h-screen bg-ink-950 text-mist-100">
      <AdminOrdersClient
        initialAuthenticated={authenticated}
        initialOrders={initialOrders}
      />
    </main>
  );
}
