"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";

interface OrderRecord {
  order_id: string;
  status: string;
  can_cancel: boolean;
  restaurant_name: string;
  total_rupees: number;
  eta_minutes: number;
  placed_at: string;
  items: Array<{ dish_id: string; name: string; quantity: number; line_total_rupees: number }>;
  timeline: Array<{ status: string; note: string; occurred_at: string }>;
}

export default function OrdersPage() {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/orders");
      if (!res.ok) {
        setMsg("Sign in on the home page to view your orders.");
        return;
      }
      const data = (await res.json()) as { orders: OrderRecord[] };
      setOrders(data.orders);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/orders")
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          setMsg("Sign in on the home page to view your orders.");
          return;
        }
        const data = (await res.json()) as { orders: OrderRecord[] };
        if (active) setOrders(data.orders);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const reorder = async (order: OrderRecord) => {
    setMsg(null);
    for (let i = 0; i < order.items.length; i++) {
      const item = order.items[i]!;
      const res = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dish_id: item.dish_id,
          quantity: item.quantity,
          replace_cart: i === 0,
        }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        setMsg(d.error?.message || `Could not re-add ${item.name} (safety or hours changed).`);
        return;
      }
    }
    setMsg(`Re-added items from ${order.restaurant_name} to your cart. Go to Genie to preview & confirm!`);
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Genie
          </Link>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        <h1 className="font-display mt-4 text-3xl font-bold tracking-tight">Order History</h1>
        {msg && (
          <div className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm font-medium">
            {msg}
          </div>
        )}

        {loading ? (
          <div className="mt-6 space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="h-32 animate-pulse rounded-3xl bg-[var(--surface)]" />
            ))}
          </div>
        ) : orders.length === 0 ? (
          <div className="mt-6 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
            <p className="text-sm font-semibold">No orders yet.</p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Place your first safe meal with Genie!
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {orders.map((ord) => (
              <div
                key={ord.order_id}
                className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold">{ord.restaurant_name}</h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      {ord.order_id} · {new Date(ord.placed_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                    </p>
                  </div>
                  <span
                    className="rounded-full px-3 py-1 text-xs font-bold"
                    style={{
                      backgroundColor:
                        ord.status === "CANCELLED" ? "var(--danger-soft)" : "var(--safe-soft)",
                      color: ord.status === "CANCELLED" ? "var(--danger)" : "var(--safe)",
                    }}
                  >
                    {ord.status.replaceAll("_", " ")}
                  </span>
                </div>

                <ul className="mt-3 space-y-1 text-sm">
                  {ord.items.map((it) => (
                    <li key={it.dish_id} className="flex justify-between">
                      <span>
                        {it.quantity}× {it.name}
                      </span>
                      <span className="font-medium">₹{it.line_total_rupees}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                  <span className="text-sm font-bold">Total: ₹{ord.total_rupees}</span>
                  <button
                    type="button"
                    onClick={() => void reorder(ord)}
                    className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)]"
                  >
                    Order again
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
