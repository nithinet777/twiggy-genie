"use client";

import Link from "next/link";
import { History, LogOut, Plug, User } from "lucide-react";
import { BrandMark } from "./BrandMark";
import { ThemeToggle } from "./ThemeToggle";

interface AppHeaderProps {
  city?: string;
  userName?: string;
  onLogout?: () => void;
}

export function AppHeader({ city, userName, onLogout }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <BrandMark className="h-8 w-8" />
          <div className="leading-tight">
            <span className="font-display block text-lg font-bold tracking-tight text-[var(--text)]">
              Twiggy Genie
            </span>
            {city && (
              <span className="block text-xs font-medium text-[var(--text-muted)]">
                {city}
              </span>
            )}
          </div>
        </Link>

        <nav className="flex items-center gap-1.5 sm:gap-2">
          <Link
            href="/orders"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] transition hover:bg-[var(--surface-muted)]"
          >
            <History className="h-4 w-4" />
            <span className="hidden sm:inline">Orders</span>
          </Link>
          <Link
            href="/connect"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] transition hover:bg-[var(--surface-muted)]"
          >
            <Plug className="h-4 w-4" />
            <span className="hidden sm:inline">MCP</span>
          </Link>
          <Link
            href="/profile"
            title={userName ?? "Profile"}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] transition hover:bg-[var(--surface-muted)]"
          >
            <User className="h-4 w-4" />
            <span className="hidden sm:inline">Profile</span>
          </Link>
          <ThemeToggle />
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
