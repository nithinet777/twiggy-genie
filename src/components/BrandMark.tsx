export function BrandMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="40" height="40" rx="12" fill="var(--accent)" />
      {/* Warm minimal tiffin + steam emblem */}
      <path
        d="M12 22h16v6a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4v-6Z"
        fill="#FAF7F2"
      />
      <path
        d="M10.5 21a9.5 9.5 0 0 1 19 0H10.5Z"
        fill="#FAF7F2"
        opacity="0.92"
      />
      <circle cx="20" cy="10.5" r="2" fill="#FAF7F2" />
      <path
        d="M16 26h8"
        stroke="var(--accent)"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
