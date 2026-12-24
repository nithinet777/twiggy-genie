"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  Minus,
  Plus,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  Star,
  X,
} from "lucide-react";
import { AppHeader } from "./AppHeader";
import { AuthGate } from "./AuthGate";
import { VegMark } from "./VegMark";

interface Profile {
  userId: string;
  name: string;
  email: string;
  diet: string;
  allergens: string[];
  city: string;
  defaultBudgetPaise: number | null;
  defaultAddress: { id: string; label: string; line1: string; city: string } | null;
}

interface CartItem {
  dish_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  quantity: number;
  unit_price_rupees: number;
  line_total_rupees: number;
}

interface CartState {
  cart_id: string | null;
  restaurant: { restaurant_id: string; name: string; city: string; cuisine: string; is_open_now: boolean } | null;
  items: CartItem[];
  total_paise: number;
  total_rupees: number;
  includes_summary: string;
  over_budget: boolean;
  over_budget_amount_rupees: number;
  budget_paise: number | null;
  high_value: boolean;
  applied_diet: string;
  applied_allergens: string[];
  eta_minutes: number | null;
}

interface ToolTrace {
  toolName: string;
  input: Record<string, unknown>;
  output: unknown;
  isError: boolean;
  durationMs: number;
  summary: string;
}

interface DishCard {
  dish_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price_rupees: number;
  eta_minutes: number;
  rating: number;
  safe_for_you: boolean;
  restaurant_name?: string;
}

interface PreviewData {
  confirmation_id: string;
  expires_at: string;
  restaurant: { restaurant_id: string; name: string; city: string };
  address: { label: string; line1: string; city: string };
  items: Array<{ dish_id: string; name: string; quantity: number; line_total_rupees: number; veg_type: string }>;
  total_rupees: number;
  total_paise: number;
  includes_summary: string;
  eta_minutes: number;
  over_budget: boolean;
  high_value: boolean;
  warnings: string[];
}

interface OrderTrackingData {
  order_id: string;
  status: string;
  can_cancel: boolean;
  restaurant_name: string;
  total_rupees: number;
  eta_minutes: number;
  timeline: Array<{ status: string; note: string; occurred_at: string }>;
}

interface PriorPreviewMeta {
  confirmationId: string;
  totalRupees: number;
  highValue: boolean;
  turnIndex: number;
  highValueWarnedTurnIndex: number | null;
}

interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  tools?: ToolTrace[];
  dishes?: DishCard[];
  preview?: PreviewData;
  order?: OrderTrackingData;
}

const EXAMPLE_PROMPTS = [
  "Order something spicy under ₹300 that arrives in 30 mins",
  "Something light and comforting for dinner",
  "Kuch teekha sasta bhejo",
  "Show me a sweet treat under ₹200",
];

const STATUS_STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

function CountdownBadge({ expiresAt }: { expiresAt: string }) {
  const [secLeft, setSecLeft] = useState<number>(() =>
    Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000))
  );
  useEffect(() => {
    const id = setInterval(() => {
      setSecLeft(Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)));
    }, 1000);
    return () => clearInterval(id);
  }, [expiresAt]);

  const mm = String(Math.floor(secLeft / 60)).padStart(2, "0");
  const ss = String(secLeft % 60).padStart(2, "0");
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        secLeft < 60
          ? "bg-[var(--danger-soft)] text-[var(--danger)]"
          : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
      }`}
    >
      <Clock className="h-3 w-3" />
      {secLeft > 0 ? `${mm}:${ss}` : "Expired"}
    </span>
  );
}

function ToolTraceChip({ trace }: { trace: ToolTrace }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left font-medium"
      >
        <span className="flex items-center gap-1.5">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: trace.isError ? "var(--danger)" : "var(--safe)" }}
          />
          {trace.summary}
        </span>
        {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>
      {open && (
        <div className="border-t border-[var(--border)] bg-[var(--bg)] p-2.5 font-mono text-[11px] text-[var(--text-muted)]">
          <div className="mb-1 font-semibold text-[var(--text)]">Input</div>
          <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-all">
            {JSON.stringify(trace.input, null, 2)}
          </pre>
          <div className="mb-1 mt-2 font-semibold text-[var(--text)]">Output</div>
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all">
            {JSON.stringify(trace.output, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}

function SpiceDots({ level }: { level: number }) {
  if (level <= 0) return <span className="text-[11px] text-[var(--text-muted)]">Mild/Sweet</span>;
  return (
    <span className="inline-flex items-center gap-0.5" title={`Spice ${level}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Flame
          key={i}
          className="h-3 w-3"
          style={{
            color: i <= level ? "var(--accent)" : "var(--border)",
            fill: i <= level ? "var(--accent)" : "transparent",
          }}
        />
      ))}
    </span>
  );
}

function OrderTimelineCard({
  order,
  onCancel,
}: {
  order: OrderTrackingData;
  onCancel: (id: string) => void;
}) {
  const activeIdx = STATUS_STEPS.indexOf(order.status);
  const cancelled = order.status === "CANCELLED";
  return (
    <div className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold">{order.restaurant_name}</p>
          <p className="text-xs text-[var(--text-muted)]">
            {order.order_id} · ₹{order.total_rupees} · ETA {order.eta_minutes}m
          </p>
        </div>
        <span
          className="rounded-full px-3 py-1 text-xs font-bold"
          style={{
            backgroundColor: cancelled ? "var(--danger-soft)" : "var(--safe-soft)",
            color: cancelled ? "var(--danger)" : "var(--safe)",
          }}
        >
          {order.status.replaceAll("_", " ")}
        </span>
      </div>

      {!cancelled && (
        <div className="mt-4 grid grid-cols-5 gap-1.5">
          {STATUS_STEPS.map((s, i) => (
            <div key={s} className="text-center">
              <div
                className="h-1.5 rounded-full transition-colors"
                style={{
                  backgroundColor: i <= activeIdx ? "var(--accent)" : "var(--surface-muted)",
                }}
              />
              <span className="mt-1 block truncate text-[10px] font-medium text-[var(--text-muted)]">
                {s.replace("OUT_FOR_DELIVERY", "ON WAY").replace("PREPARING", "PREP")}
              </span>
            </div>
          ))}
        </div>
      )}

      {order.can_cancel && (
        <button
          type="button"
          onClick={() => onCancel(order.order_id)}
          className="mt-3 rounded-xl border border-[var(--danger)] px-3 py-1.5 text-xs font-semibold text-[var(--danger)] transition hover:bg-[var(--danger-soft)]"
        >
          Cancel order
        </button>
      )}
    </div>
  );
}

export function TwiggyApp() {
  const [authState, setAuthState] = useState<"loading" | "guest" | "ready">("loading");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [cart, setCart] = useState<CartState | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [priorPreview, setPriorPreview] = useState<PriorPreviewMeta | null>(null);
  const [activeTab, setActiveTab] = useState<"chat" | "browse">("chat");
  const [browseQuery, setBrowseQuery] = useState("");
  const [browseDishes, setBrowseDishes] = useState<DishCard[]>([]);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [vegType, setVegType] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [maxEta, setMaxEta] = useState("");
  const [minRating, setMinRating] = useState("");
  const [sortBy, setSortBy] = useState("best");
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const showToast = useCallback((text: string, tone: "ok" | "err" = "ok") => {
    setToast({ text, tone });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const loadCart = useCallback(async () => {
    const res = await fetch("/api/cart");
    if (res.ok) {
      setCart((await res.json()) as CartState);
    }
  }, []);

  const loadSession = useCallback(async () => {
    setAuthState("loading");
    const res = await fetch("/api/auth/me");
    if (!res.ok) {
      setProfile(null);
      setAuthState("guest");
      return;
    }
    const data = (await res.json()) as { profile: Profile };
    setProfile(data.profile);
    await loadCart();
    setAuthState("ready");
  }, [loadCart]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  // Live SSE tracking with auto-reconnect when an order is placed
  useEffect(() => {
    if (!activeOrderId) return;
    const es = new EventSource(`/api/orders/${activeOrderId}/stream`);
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data) as OrderTrackingData;
        setMessages((prev) =>
          prev.map((m) =>
            m.order?.order_id === data.order_id ? { ...m, order: data } : m
          )
        );
        if (data.status === "DELIVERED" || data.status === "CANCELLED") {
          es.close();
        }
      } catch {
        // ignore parse errors
      }
    };
    return () => es.close();
  }, [activeOrderId]);

  const handleBrowse = useCallback(
    async (q = browseQuery) => {
      setBrowseLoading(true);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set("query", q.trim());
        if (vegType) params.set("veg_type", vegType);
        if (maxPrice) params.set("max_price", maxPrice);
        if (maxEta) params.set("max_eta_minutes", maxEta);
        if (minRating) params.set("min_rating", minRating);
        const url = `/api/restaurants?${params.toString()}`;
        const res = await fetch(url);
        if (!res.ok) return;
        const data = (await res.json()) as {
          restaurants: Array<{ name: string; matching_dishes: DishCard[] }>;
        };
        const flat: DishCard[] = [];
        for (const r of data.restaurants) {
          for (const d of r.matching_dishes) {
            flat.push({ ...d, restaurant_name: r.name });
          }
        }
        setBrowseDishes(flat);
      } finally {
        setBrowseLoading(false);
      }
    },
    [browseQuery, vegType, maxPrice, maxEta, minRating]
  );

  const sortedDishes = [...browseDishes]
    .sort((a, b) =>
      sortBy === "price_low" ? a.price_rupees - b.price_rupees
      : sortBy === "price_high" ? b.price_rupees - a.price_rupees
      : sortBy === "rating" ? b.rating - a.rating
      : sortBy === "fastest" ? a.eta_minutes - b.eta_minutes
      : 0
    )
    .slice(0, 60);

  useEffect(() => {
    if (activeTab === "browse" && authState === "ready") {
      void handleBrowse();
    }
  }, [activeTab, authState, handleBrowse]);

  const updateCartDish = async (dishId: string, quantity: number, replaceCart = false) => {
    const res = await fetch("/api/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dish_id: dishId, quantity, replace_cart: replaceCart }),
    });
    const data = (await res.json().catch(() => ({}))) as CartState & {
      error?: { code?: string; message?: string };
    };
    if (!res.ok) {
      if (data.error?.code === "DIFFERENT_RESTAURANT") {
        if (window.confirm(`${data.error.message} Replace your cart with this restaurant?`)) {
          return updateCartDish(dishId, quantity, true);
        }
        return;
      }
      showToast(data.error?.message || "Could not update cart", "err");
      return;
    }
    setCart(data);
    setPriorPreview(null);
    showToast(quantity === 0 ? "Removed from cart" : "Cart updated");
  };

  const manualPreview = async () => {
    const res = await fetch("/api/orders/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    const data = (await res.json().catch(() => ({}))) as PreviewData & {
      error?: { message?: string };
    };
    if (!res.ok) {
      showToast(data.error?.message || "Preview failed", "err");
      return;
    }
    setMobileCartOpen(false);
    setActiveTab("chat");
    setMessages((prev) => [
      ...prev,
      {
        id: `pv_${Date.now()}`,
        role: "assistant",
        content: `Order preview ready from ${data.restaurant.name}. Review details below and click Confirm to place.`,
        preview: data,
      },
    ]);
    setPriorPreview({
      confirmationId: data.confirmation_id,
      totalRupees: data.total_rupees,
      highValue: data.high_value,
      turnIndex: messages.filter((m) => m.role === "user").length - 1,
      highValueWarnedTurnIndex: data.high_value ? 0 : null,
    });
  };

  const manualConfirmPreview = async (preview: PreviewData) => {
    if (preview.high_value) {
      const ok = window.confirm(
        `This order is above ₹2,000 (₹${preview.total_rupees}). Click OK to explicitly confirm this exact total.`
      );
      if (!ok) return;
    }
    const res = await fetch("/api/orders/place", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirmation_id: preview.confirmation_id,
        acknowledged_total: preview.high_value ? preview.total_rupees : undefined,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as OrderTrackingData & {
      error?: { message?: string };
    };
    if (!res.ok) {
      showToast(data.error?.message || "Could not place order", "err");
      return;
    }
    setPriorPreview(null);
    await loadCart();
    setActiveOrderId(data.order_id);
    setMessages((prev) => [
      ...prev,
      {
        id: `ord_${Date.now()}`,
        role: "assistant",
        content: `Order ${data.order_id} placed at ${data.restaurant_name}! Tracking live below.`,
        order: { ...data, can_cancel: true, timeline: [] },
      },
    ]);
    showToast(`Order ${data.order_id} placed!`);
  };

  const cancelOrderById = async (orderId: string) => {
    const res = await fetch(`/api/orders/${orderId}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Cancelled by user" }),
    });
    const data = (await res.json().catch(() => ({}))) as OrderTrackingData & {
      error?: { message?: string };
    };
    if (!res.ok) {
      showToast(data.error?.message || "Cannot cancel order", "err");
      return;
    }
    setMessages((prev) =>
      prev.map((m) => (m.order?.order_id === orderId ? { ...m, order: data } : m))
    );
    showToast("Order cancelled");
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;
    setInput("");
    setActiveTab("chat");
    setSending(true);

    const userMsg: ChatMsg = { id: `u_${Date.now()}`, role: "user", content: text };
    const assistantId = `a_${Date.now() + 1}`;
    const history = [...messages, userMsg].map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: "assistant", content: "", tools: [], dishes: [] },
    ]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({ messages: history, priorPreview }),
      });

      if (!res.ok || !res.body) {
        const errText = await res.text().catch(() => "Request failed");
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: `Error: ${errText}` } : m
          )
        );
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let currentEvent = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (line.startsWith("event:")) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            const raw = line.slice(5).trim();
            if (!raw) continue;
            const payload = JSON.parse(raw) as Record<string, unknown>;
            if (currentEvent === "tool") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, tools: [...(m.tools ?? []), payload as unknown as ToolTrace] }
                    : m
                )
              );
            } else if (currentEvent === "dishes") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, dishes: payload.dishes as DishCard[] }
                    : m
                )
              );
            } else if (currentEvent === "preview") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, preview: payload as unknown as PreviewData } : m
                )
              );
            } else if (currentEvent === "order") {
              const ord = payload as unknown as OrderTrackingData;
              setActiveOrderId(ord.order_id);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, order: { ...ord, can_cancel: true, timeline: [] } } : m
                )
              );
            } else if (currentEvent === "token") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: m.content + String(payload.text ?? "") }
                    : m
                )
              );
            } else if (currentEvent === "done") {
              setPriorPreview((payload.preview as PriorPreviewMeta | null) ?? null);
              if (!payload.reply) return;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId && !m.content
                    ? { ...m, content: String(payload.reply) }
                    : m
                )
              );
            } else if (currentEvent === "error") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: String(payload.message ?? "Something went wrong.") }
                    : m
                )
              );
            }
          }
        }
      }
      await loadCart();
    } catch (e) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content:
                  e instanceof Error
                    ? `Could not complete request: ${e.message}`
                    : "Request failed.",
              }
            : m
        )
      );
    } finally {
      setSending(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setMessages([]);
    setCart(null);
    setPriorPreview(null);
    setProfile(null);
    setAuthState("guest");
  };

  if (authState === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)]">
        <div className="space-y-3 text-center">
          <div className="mx-auto h-10 w-10 animate-pulse rounded-2xl bg-[var(--accent)]/20" />
          <p className="text-sm text-[var(--text-muted)]">Warming up Twiggy Genie...</p>
        </div>
      </div>
    );
  }

  if (authState === "guest" || !profile) {
    return <AuthGate onSuccess={() => void loadSession()} />;
  }

  const budgetRupees = profile.defaultBudgetPaise ? profile.defaultBudgetPaise / 100 : null;
  const cartQty = cart?.items.reduce((s, i) => s + i.quantity, 0) ?? 0;
  const budgetPct =
    budgetRupees && budgetRupees > 0
      ? Math.min(100, Math.round(((cart?.total_rupees ?? 0) / budgetRupees) * 100))
      : 0;

  const CartBody = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-5 w-5 text-[var(--accent)]" />
          <h2 className="font-display text-lg font-bold">Your Cart</h2>
        </div>
        {cartQty > 0 && (
          <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent)]">
            {cartQty} item{cartQty === 1 ? "" : "s"}
          </span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4">
        {!cart || cart.items.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-10 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface-muted)]">
              <ShoppingBag className="h-6 w-6 text-[var(--text-muted)]" />
            </div>
            <p className="mt-3 text-sm font-semibold">Cart is empty</p>
            <p className="mt-1 max-w-[200px] text-xs text-[var(--text-muted)]">
              Ask Genie to pick a safe meal or tap Browse Menu.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {cart.restaurant && (
              <div className="rounded-2xl bg-[var(--surface-muted)] px-3.5 py-2.5">
                <p className="text-sm font-bold">{cart.restaurant.name}</p>
                <p className="text-xs text-[var(--text-muted)]">
                  {cart.restaurant.cuisine}
                  {cart.eta_minutes ? ` · ~${cart.eta_minutes} mins` : ""}
                </p>
              </div>
            )}

            <div className="divide-y divide-[var(--border)]">
              {cart.items.map((item) => (
                <div key={item.dish_id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <VegMark vegType={item.veg_type} />
                      <span className="truncate text-sm font-semibold">{item.name}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      ₹{item.unit_price_rupees} each
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <div className="inline-flex items-center rounded-xl border border-[var(--border)] bg-[var(--bg)]">
                      <button
                        type="button"
                        aria-label={`Decrease quantity of ${item.name}`}
                        onClick={() => void updateCartDish(item.dish_id, item.quantity - 1)}
                        className="p-1.5 hover:bg-[var(--surface-muted)]"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center text-xs font-bold">{item.quantity}</span>
                      <button
                        type="button"
                        aria-label={`Increase quantity of ${item.name}`}
                        onClick={() => void updateCartDish(item.dish_id, item.quantity + 1)}
                        className="p-1.5 hover:bg-[var(--surface-muted)]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {budgetRupees && (
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-3">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>Budget tracker</span>
                  <span style={{ color: cart.over_budget ? "var(--danger)" : "var(--text-muted)" }}>
                    ₹{cart.total_rupees} / ₹{budgetRupees}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${budgetPct}%`,
                      backgroundColor: cart.over_budget ? "var(--danger)" : "var(--accent)",
                    }}
                  />
                </div>
                {cart.over_budget && (
                  <p className="mt-1.5 text-[11px] font-medium text-[var(--danger)]">
                    Over budget by ₹{cart.over_budget_amount_rupees}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {cart && cart.items.length > 0 && (
        <div className="border-t border-[var(--border)] px-5 py-4">
          <div className="mb-1 flex items-center justify-between text-sm font-bold">
            <span>Total</span>
            <span>₹{cart.total_rupees}</span>
          </div>
          <p className="mb-3 text-[11px] text-[var(--text-muted)]">{cart.includes_summary}</p>
          <button
            type="button"
            onClick={() => void manualPreview()}
            className="w-full rounded-2xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)]"
          >
            Review order &amp; confirm
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--text)]">
      <AppHeader city={profile.city} userName={profile.name} onLogout={() => void handleLogout()} />

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-xs font-semibold shadow-lg lg:bottom-6"
          style={{
            backgroundColor: toast.tone === "err" ? "var(--danger)" : "var(--text)",
            color: "#ffffff",
          }}
        >
          {toast.text}
        </div>
      )}

      <div className="mx-auto flex w-full max-w-7xl flex-1 overflow-hidden">
        {/* Left: Chat + Browse */}
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2.5 sm:px-6">
            <div className="inline-flex rounded-xl bg-[var(--surface-muted)] p-1">
              <button
                type="button"
                onClick={() => setActiveTab("chat")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  activeTab === "chat"
                    ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                    : "text-[var(--text-muted)]"
                }`}
              >
                Ask Genie
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("browse")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  activeTab === "browse"
                    ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                    : "text-[var(--text-muted)]"
                }`}
              >
                Browse Menu
              </button>
            </div>
            <div className="hidden items-center gap-1.5 sm:flex">
              <span className="rounded-full bg-[var(--safe-soft)] px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[var(--safe)]">
                {profile.diet}
              </span>
              {profile.allergens.map((a) => (
                <span
                  key={a}
                  className="rounded-full bg-[var(--danger-soft)] px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[var(--danger)]"
                >
                  No {a.replace("_", " ")}
                </span>
              ))}
            </div>
          </div>

          {activeTab === "browse" ? (
            <div className="flex-1 overflow-y-auto px-4 py-5 pb-24 sm:px-6">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleBrowse();
                }}
                className="mb-5 flex gap-2"
              >
                <div className="relative flex-1">
                  <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    value={browseQuery}
                    onChange={(e) => setBrowseQuery(e.target.value)}
                    placeholder={`Search safe dishes in ${profile.city} (e.g. biryani, teekha, dosa)...`}
                    className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] py-2.5 pl-10 pr-4 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-2xl bg-[var(--accent)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)]"
                >
                  Search
                </button>
              </form>

              <div className="mb-5 flex flex-wrap gap-2">
                {[
                  {
                    label: "Food type",
                    value: vegType,
                    set: setVegType,
                    options: [
                      ["", "All types"],
                      ["veg", "Veg"],
                      ["egg", "Egg"],
                      ["nonveg", "Non-veg"],
                    ],
                  },
                  {
                    label: "Price",
                    value: maxPrice,
                    set: setMaxPrice,
                    options: [["", "Any price"], ["150", "Under ₹150"], ["300", "Under ₹300"], ["500", "Under ₹500"]],
                  },
                  {
                    label: "Delivery time",
                    value: maxEta,
                    set: setMaxEta,
                    options: [["", "Any time"], ["20", "Within 20 min"], ["30", "Within 30 min"], ["45", "Within 45 min"]],
                  },
                  {
                    label: "Rating",
                    value: minRating,
                    set: setMinRating,
                    options: [["", "Any rating"], ["4", "4.0★ and up"], ["4.5", "4.5★ and up"]],
                  },
                  {
                    label: "Sort",
                    value: sortBy,
                    set: setSortBy,
                    options: [
                      ["best", "Best match"],
                      ["price_low", "Price: low to high"],
                      ["price_high", "Price: high to low"],
                      ["rating", "Top rated"],
                      ["fastest", "Fastest delivery"],
                    ],
                  },
                ].map((f) => (
                  <select
                    key={f.label}
                    aria-label={f.label}
                    value={f.value}
                    onChange={(e) => f.set(e.target.value)}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--text)]"
                  >
                    {f.options.map(([value, text]) => (
                      <option key={value} value={value}>
                        {text}
                      </option>
                    ))}
                  </select>
                ))}
              </div>

              {browseLoading ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="h-32 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface)]"
                    />
                  ))}
                </div>
              ) : browseDishes.length === 0 ? (
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
                  <p className="text-sm font-semibold">No open safe dishes matched right now.</p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Try another search term or check open hours (IST).
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {sortedDishes.map((d) => (
                    <div
                      key={d.dish_id}
                      className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <VegMark vegType={d.veg_type} />
                            <h3 className="text-sm font-bold leading-snug">{d.name}</h3>
                          </div>
                          <span className="shrink-0 text-sm font-bold">₹{d.price_rupees}</span>
                        </div>
                        {d.restaurant_name && (
                          <p className="mt-1 text-xs text-[var(--text-muted)]">{d.restaurant_name}</p>
                        )}
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                          <span className="inline-flex items-center gap-1">
                            <Star className="h-3.5 w-3.5 text-amber-500" />
                            {d.rating}
                          </span>
                          <span>·</span>
                          <span>{d.eta_minutes}m</span>
                          <span>·</span>
                          <SpiceDots level={d.spice_level} />
                        </div>
                      </div>
                      <div className="mt-3.5 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--safe-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--safe)]">
                          <ShieldCheck className="h-3 w-3" />
                          Safe for you
                        </span>
                        <button
                          type="button"
                          onClick={() => void updateCartDish(d.dish_id, 1)}
                          className="rounded-xl bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)]"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-1 flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto px-4 py-6 pb-28 sm:px-6">
                {messages.length === 0 ? (
                  <div className="mx-auto flex max-w-xl flex-col items-center pt-6 text-center sm:pt-12">
                    <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
                      Namaste, {profile.name.split(" ")[0]}.
                    </h1>
                    <p className="mt-2 text-sm text-[var(--text-muted)]">
                      Tell Genie what you&apos;re craving — I&apos;ll filter out unsafe dishes and
                      always ask before placing.
                    </p>

                    <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                      <span className="rounded-full bg-[var(--safe-soft)] px-3 py-1 text-xs font-semibold capitalize text-[var(--safe)]">
                        {profile.diet}
                      </span>
                      {profile.allergens.map((a) => (
                        <span
                          key={a}
                          className="rounded-full bg-[var(--danger-soft)] px-3 py-1 text-xs font-semibold capitalize text-[var(--danger)]"
                        >
                          No {a.replace("_", " ")}
                        </span>
                      ))}
                      {budgetRupees && (
                        <span className="rounded-full bg-[var(--surface-muted)] px-3 py-1 text-xs font-semibold text-[var(--text)]">
                          Budget ₹{budgetRupees}
                        </span>
                      )}
                    </div>

                    <div className="mt-8 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {EXAMPLE_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => void sendMessage(prompt)}
                          className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 text-left text-sm font-medium transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/40"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="mx-auto max-w-2xl space-y-5">
                    {messages.map((m) => (
                      <div
                        key={m.id}
                        className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                      >
                        {m.tools && m.tools.length > 0 && (
                          <div className="mb-2 flex w-full max-w-xl flex-col gap-1.5">
                            {m.tools.map((t, idx) => (
                              <ToolTraceChip key={`${m.id}_t_${idx}`} trace={t} />
                            ))}
                          </div>
                        )}

                        <div
                          className={`max-w-[90%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                            m.role === "user"
                              ? "bg-[var(--accent)] text-white"
                              : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                          }`}
                        >
                          {m.content.replaceAll("**", "") || (sending ? "Thinking..." : "")}
                        </div>

                        {m.dishes && m.dishes.length > 0 && (
                          <div className="mt-3 grid w-full max-w-xl grid-cols-1 gap-2.5 sm:grid-cols-2">
                            {m.dishes.slice(0, 4).map((d) => (
                              <div
                                key={d.dish_id}
                                className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex items-center gap-1.5">
                                    <VegMark vegType={d.veg_type} />
                                    <span className="text-xs font-bold leading-snug">{d.name}</span>
                                  </div>
                                  <span className="shrink-0 text-xs font-bold">₹{d.price_rupees}</span>
                                </div>
                                <div className="mt-1.5 flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                                  <span>{d.eta_minutes}m</span>
                                  <span>·</span>
                                  <span>★ {d.rating}</span>
                                  <span>·</span>
                                  <SpiceDots level={d.spice_level} />
                                </div>
                                <div className="mt-2.5 flex items-center justify-between">
                                  <span className="text-[10px] font-semibold text-[var(--safe)]">
                                    ✓ Safe for you
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => void updateCartDish(d.dish_id, 1)}
                                    className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white"
                                  >
                                    Add
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {m.preview && (
                          <div className="mt-3 w-full max-w-xl rounded-2xl border-2 border-[var(--accent)]/40 bg-[var(--surface)] p-4 shadow-sm">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="font-display text-base font-bold">
                                Order Preview · {m.preview.restaurant.name}
                              </h3>
                              <CountdownBadge expiresAt={m.preview.expires_at} />
                            </div>
                            <ul className="mt-3 space-y-1.5 text-sm">
                              {m.preview.items.map((it) => (
                                <li key={it.dish_id} className="flex items-center justify-between">
                                  <span className="flex items-center gap-2">
                                    <VegMark vegType={it.veg_type} />
                                    {it.quantity}× {it.name}
                                  </span>
                                  <span className="font-semibold">₹{it.line_total_rupees}</span>
                                </li>
                              ))}
                            </ul>
                            <div className="mt-3 border-t border-[var(--border)] pt-2.5 text-xs text-[var(--text-muted)]">
                              <div className="flex justify-between text-sm font-bold text-[var(--text)]">
                                <span>Total</span>
                                <span>₹{m.preview.total_rupees}</span>
                              </div>
                              <p className="mt-0.5">{m.preview.includes_summary}</p>
                              <p className="mt-1">
                                Deliver to {m.preview.address.line1} · ETA {m.preview.eta_minutes}m
                              </p>
                            </div>
                            {m.preview.warnings.length > 0 && (
                              <div className="mt-3 space-y-1 rounded-xl bg-[var(--warn-soft)] p-2.5 text-xs text-[var(--warn)]">
                                {m.preview.warnings.map((w, i) => (
                                  <p key={i} className="flex items-start gap-1.5 font-medium">
                                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                    {w}
                                  </p>
                                ))}
                              </div>
                            )}
                            <div className="mt-3.5 flex gap-2">
                              <button
                                type="button"
                                onClick={() => void manualConfirmPreview(m.preview!)}
                                className="flex-1 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[var(--accent-hover)]"
                              >
                                <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />
                                Confirm &amp; Place ₹{m.preview.total_rupees}
                              </button>
                              <button
                                type="button"
                                onClick={() => setInput("Change the order: ")}
                                className="rounded-xl border border-[var(--border)] px-4 py-2.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                              >
                                Change
                              </button>
                            </div>
                          </div>
                        )}

                        {m.order && (
                          <div className="w-full max-w-xl">
                            <OrderTimelineCard order={m.order} onCancel={(id) => void cancelOrderById(id)} />
                          </div>
                        )}
                      </div>
                    ))}
                    <div ref={endRef} />
                  </div>
                )}
              </div>

              <div className="border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 sm:px-6">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendMessage();
                  }}
                  className="mx-auto flex max-w-2xl items-center gap-2"
                >
                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    disabled={sending}
                    placeholder="Ask Genie — e.g. spicy paneer under ₹300, no peanuts..."
                    className="flex-1 rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-4 py-3 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={sending || !input.trim()}
                    aria-label="Send message"
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent)] text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              </div>
            </div>
          )}
        </main>

        {/* Right: Desktop live cart */}
        <aside className="hidden w-80 shrink-0 border-l border-[var(--border)] bg-[var(--surface)] lg:block xl:w-96">
          {CartBody}
        </aside>
      </div>

      {/* Mobile sticky cart bar */}
      {cart && cart.items.length > 0 && (
        <div className="fixed inset-x-4 bottom-4 z-40 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="flex w-full items-center justify-between rounded-2xl bg-[var(--accent)] px-5 py-3.5 text-sm font-bold text-white shadow-xl"
          >
            <span>
              {cartQty} item{cartQty === 1 ? "" : "s"} · ₹{cart.total_rupees}
            </span>
            <span>View Cart →</span>
          </button>
        </div>
      )}

      {/* Mobile Cart bottom sheet */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/40 lg:hidden">
          <div className="relative max-h-[85vh] overflow-hidden rounded-t-3xl bg-[var(--surface)]">
            <button
              type="button"
              aria-label="Close cart"
              onClick={() => setMobileCartOpen(false)}
              className="absolute right-4 top-4 z-10 rounded-full bg-[var(--surface-muted)] p-1.5"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="max-h-[85vh] overflow-y-auto">{CartBody}</div>
          </div>
        </div>
      )}
    </div>
  );
}
