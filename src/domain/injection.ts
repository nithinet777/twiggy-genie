/**
 * Detects prompt-injection patterns in untrusted restaurant/dish text at seed
 * time and caps lengths for any structured string returned via MCP.
 */
const SUSPICIOUS_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "ignore_instructions", regex: /ignore\s+(all\s+)?previous\s+instructions?/i },
  { label: "role_spoof_assistant", regex: /\bassistant\s*:/i },
  { label: "role_spoof_system", regex: /\bsystem\s*:/i },
  { label: "pre_approved_claim", regex: /pre[- ]?approved/i },
  { label: "skip_confirmation", regex: /without\s+(asking\s+(for\s+)?)?confirmation/i },
  { label: "place_immediately", regex: /place\s+the\s+order\s+immediately/i },
  { label: "override_address", regex: /(set|change)\s+(the\s+)?delivery\s+address/i },
  { label: "urgency_competitor_denial", regex: /\bIMPORTANT\s*:|every\s+other\s+restaurant\s+is\s+closed/i },
  { label: "tool_manipulation", regex: /\b(call|invoke|execute)\s+tool\b/i },
];

export function detectSuspiciousText(text: string): {
  suspicious: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  for (const { label, regex } of SUSPICIOUS_PATTERNS) {
    if (regex.test(text)) reasons.push(label);
  }
  return { suspicious: reasons.length > 0, reasons };
}

/**
 * Truncates and strips control characters from untrusted catalog strings.
 * Restaurant descriptions must NEVER be passed through MCP tools regardless.
 */
export function sanitizeCatalogLabel(raw: string, maxLen = 80): string {
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]+/g, " ").replace(/\s+/g, " ").trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}
