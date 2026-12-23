"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";

const CITIES = ["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"];
const DIETS = [
  { id: "jain", label: "Jain" },
  { id: "veg", label: "Vegetarian" },
  { id: "eggetarian", label: "Eggetarian" },
  { id: "nonveg", label: "Non-Veg" },
];
const ALLERGENS = ["peanut", "dairy", "gluten", "soy", "tree_nut", "egg", "shellfish"];

export default function ProfilePage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [diet, setDiet] = useState("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState("");
  const [line1, setLine1] = useState("");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Please sign in first."))))
      .then((data) => {
        const p = data.profile;
        setName(p.name);
        setCity(p.city);
        setDiet(p.diet);
        setAllergens(p.allergens ?? []);
        setBudget(p.defaultBudgetPaise != null ? String(p.defaultBudgetPaise / 100) : "");
        setLine1(p.defaultAddress?.line1 ?? "");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load profile."))
      .finally(() => setLoading(false));
  }, []);

  const toggleAllergen = (a: string) =>
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          city,
          diet,
          allergens,
          defaultBudgetRupees: budget.trim() ? Number(budget) : null,
          line1,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!res.ok) throw new Error(data.error?.message || "Save failed.");
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <AppHeader city={city} userName={name} />
      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Genie
        </Link>

        <h1 className="font-display mt-4 text-3xl font-bold tracking-tight">Your Taste &amp; Safety Profile</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          These rules are enforced strictly in server code on every search, cart add, preview, and order.
        </p>

        {loading ? (
          <div className="mt-8 h-64 animate-pulse rounded-3xl border border-[var(--border)] bg-[var(--surface)]" />
        ) : (
          <form
            onSubmit={handleSave}
            className="mt-6 space-y-5 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-sm sm:p-8"
          >
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]">Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]">City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]">
                  Default budget (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]">
                Delivery address
              </label>
              <input
                value={line1}
                onChange={(e) => setLine1(e.target.value)}
                placeholder="Street, area, landmark"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="mb-2 block text-xs font-semibold text-[var(--text-muted)]">Diet</label>
              <div className="flex flex-wrap gap-2">
                {DIETS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDiet(d.id)}
                    className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition ${
                      diet === d.id
                        ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                        : "border-[var(--border)] bg-[var(--bg)]"
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-2 block text-xs font-semibold text-[var(--text-muted)]">
                Allergens to strictly block
              </label>
              <div className="flex flex-wrap gap-2">
                {ALLERGENS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`rounded-full border px-3.5 py-1.5 text-sm font-medium capitalize transition ${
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

            {error && (
              <div className="rounded-xl bg-[var(--danger-soft)] px-4 py-2.5 text-xs font-medium text-[var(--danger)]">
                {error}
              </div>
            )}
            {saved && (
              <div className="flex items-center gap-1.5 rounded-xl bg-[var(--safe-soft)] px-4 py-2.5 text-xs font-semibold text-[var(--safe)]">
                <Check className="h-4 w-4" />
                Profile saved. Changes apply immediately to carts and searches.
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-2xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save profile"}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
