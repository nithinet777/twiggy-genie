/**
 * Small synonym map for Indian food search queries (including Hinglish and typos).
 */
const SYNONYM_GROUPS: string[][] = [
  ["biryani", "biriyani", "briyani", "pulav", "pulao"],
  ["spicy", "teekha", "tikha", "mirchi", "hot", "fiery", "masaledar"],
  ["mild", "light", "less spicy", "kam teekha", "halka"],
  ["cheap", "sasta", "budget", "affordable", "value"],
  ["dessert", "sweet", "mithai", "meetha", "brownie", "custard", "rasmalai", "jamun"],
  ["chinese", "noodles", "manchurian", "fried rice", "schezwan", "hakka"],
  ["south indian", "dosa", "idli", "vada", "upma", "sambar"],
  ["north indian", "paneer", "dal", "paratha", "rogan", "butter chicken", "chole"],
  ["seafood", "prawn", "fish", "crab", "coastal"],
  ["street food", "chaat", "bhel", "dabeli", "vada pav", "pani puri", "pav bhaji"],
  ["healthy", "salad", "khichdi", "sprouts", "quinoa", "grilled"],
];

export function expandQueryTerms(rawQuery: string): string[] {
  const normalized = rawQuery.trim().toLowerCase();
  if (!normalized) return [];

  const tokens = normalized
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const expanded = new Set<string>(tokens);
  expanded.add(normalized);

  for (const group of SYNONYM_GROUPS) {
    const matched = group.some(
      (phrase) => normalized.includes(phrase) || tokens.includes(phrase)
    );
    if (matched) {
      for (const phrase of group) {
        expanded.add(phrase);
      }
    }
  }
  return Array.from(expanded);
}

/**
 * Simple edit-distance / trigram overlap check for typo tolerance in JS ranking.
 */
export function trigramSimilarity(a: string, b: string): number {
  const s1 = `  ${a.toLowerCase().trim()}  `;
  const s2 = `  ${b.toLowerCase().trim()}  `;
  if (s1.length < 3 || s2.length < 3) return 0;
  const g1 = new Set<string>();
  const g2 = new Set<string>();
  for (let i = 0; i <= s1.length - 3; i++) g1.add(s1.slice(i, i + 3));
  for (let i = 0; i <= s2.length - 3; i++) g2.add(s2.slice(i, i + 3));
  let inter = 0;
  for (const g of g1) if (g2.has(g)) inter++;
  const union = g1.size + g2.size - inter;
  return union === 0 ? 0 : inter / union;
}
