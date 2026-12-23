export function VegMark({ vegType }: { vegType: string }) {
  const color =
    vegType === "veg"
      ? "#15803d"
      : vegType === "egg"
        ? "#b45309"
        : "#b91c1c";
  const label =
    vegType === "veg"
      ? "Vegetarian"
      : vegType === "egg"
        ? "Contains egg"
        : "Non-vegetarian";

  return (
    <span
      title={label}
      aria-label={label}
      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border"
      style={{ borderColor: color }}
    >
      <span
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: color }}
      />
    </span>
  );
}
