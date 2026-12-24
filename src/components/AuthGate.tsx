"use client";

import { useState } from "react";
import { ShieldCheck, Sparkles, UtensilsCrossed } from "lucide-react";
import { BrandMark } from "./BrandMark";
import { FoodSlideshow } from "./FoodSlideshow";
import { ThemeToggle } from "./ThemeToggle";

const CITIES = ["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"];
const DIETS = [
  { id: "jain", label: "Jain" },
  { id: "veg", label: "Vegetarian" },
  { id: "eggetarian", label: "Eggetarian" },
  { id: "nonveg", label: "Non-Veg" },
];
const ALLERGENS = ["peanut", "dairy", "gluten", "soy", "tree_nut", "egg", "shellfish"];

export function AuthGate({ onSuccess }: { onSuccess: () => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [diet, setDiet] = useState("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState("400");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (a: string) =>
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );

  const handleDemo = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/demo", { method: "POST" });
      if (!res.ok) throw new Error("Could not sign in to demo account.");
      onSuccess();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Demo login failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/signup";
      const payload =
        mode === "login"
          ? { email, password }
          : {
              email,
              password,
              name,
              city,
              diet,
              allergens,
              defaultBudgetRupees: budget ? Number(budget) : null,
            };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(data.error?.message || data.message || "Authentication failed.");
      }
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2.5">
          <BrandMark className="h-9 w-9" />
          <span className="font-display text-xl font-bold tracking-tight">Twiggy Genie</span>
        </div>
        <ThemeToggle />
      </div>

      <main className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-6 pb-16 pt-6 lg:grid-cols-12 lg:items-center lg:pt-12">
        <section className="lg:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-soft)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent)]">
            <ShieldCheck className="h-4 w-4" />
            Server-enforced diet &amp; allergen safety
          </div>
          <h1 className="font-display mt-5 text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
            Order what you crave.
            <br />
            Never what hurts you.
          </h1>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-[var(--text-muted)]">
            Ask Genie in plain English or Hinglish across 6 Indian cities — 120 restaurants,
            3,000 dishes. Every allergen, diet, budget, and confirmation rule is enforced
            directly in server code and exposed over remote MCP.
          </p>

          <FoodSlideshow />

          <div className="mt-8 grid max-w-md grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <Sparkles className="h-5 w-5 text-[var(--accent)]" />
              <p className="mt-2 text-sm font-semibold">Two-step confirm</p>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Single-use 5-min preview ID before any order places.
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <UtensilsCrossed className="h-5 w-5 text-[var(--accent)]" />
              <p className="mt-2 text-sm font-semibold">Manual or MCP</p>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Order in Genie, browse menus, or plug in Claude &amp; Cursor.
              </p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-6">
          <div className="mx-auto max-w-md rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-sm sm:p-8">
            <button
              type="button"
              onClick={handleDemo}
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              Try demo account (Bengaluru · Veg · No Peanuts)
            </button>

            <div className="my-5 flex items-center gap-3 text-xs text-[var(--text-muted)]">
              <div className="h-px flex-1 bg-[var(--border)]" />
              <span>or use email</span>
              <div className="h-px flex-1 bg-[var(--border)]" />
            </div>

            <div className="mb-4 grid grid-cols-2 rounded-xl bg-[var(--surface-muted)] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`rounded-lg py-2 text-sm font-semibold transition ${
                  mode === "login"
                    ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                    : "text-[var(--text-muted)]"
                }`}
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError(null);
                }}
                className={`rounded-lg py-2 text-sm font-semibold transition ${
                  mode === "signup"
                    ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                    : "text-[var(--text-muted)]"
                }`}
              >
                Sign up
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === "signup" && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[var(--text-muted)]">
                    Name
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Priya Sharma"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--text-muted)]">
                  Email
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--text-muted)]">
                  Password
                </label>
                <input
                  required
                  type="password"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                />
              </div>

              {mode === "signup" && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[var(--text-muted)]">
                        City
                      </label>
                      <select
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm"
                      >
                        {CITIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[var(--text-muted)]">
                        Budget (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={budget}
                        onChange={(e) => setBudget(e.target.value)}
                        placeholder="400"
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[var(--text-muted)]">
                      Diet
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {DIETS.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setDiet(d.id)}
                          className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                            diet === d.id
                              ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                              : "border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                          }`}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[var(--text-muted)]">
                      Allergens to block
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {ALLERGENS.map((a) => (
                        <button
                          key={a}
                          type="button"
                          onClick={() => toggleAllergen(a)}
                          className={`rounded-full border px-2.5 py-1 text-xs font-medium capitalize transition ${
                            allergens.includes(a)
                              ? "border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]"
                              : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)]"
                          }`}
                        >
                          {a.replace("_", " ")}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {error && (
                <div className="rounded-xl bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--danger)]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--text)] px-4 py-2.5 text-sm font-semibold text-[var(--bg)] transition hover:opacity-90 disabled:opacity-60"
              >
                {loading
                  ? "Please wait..."
                  : mode === "login"
                    ? "Log in"
                    : "Create account"}
              </button>
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}
