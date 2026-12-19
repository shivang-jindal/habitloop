/** ASCII progress bar: [####------] 2/4 */
export function progressBar(count: number, target: number, width = 10): string {
  const safeWidth = Math.max(1, Math.floor(width));
  const ratio = target <= 0 ? 0 : Math.min(1, Math.max(0, count / target));
  const filled = Math.round(ratio * safeWidth);
  return `[${"#".repeat(filled)}${"-".repeat(safeWidth - filled)}] ${count}/${target}`;
}

/** ASCII streak marker. One caret per heat tier - no emoji. */
export function streakFlame(streak: number): string {
  if (streak <= 0) return "-";
  const flame = streak >= 7 ? "^^^" : streak >= 3 ? "^^" : "^";
  return `${flame} ${streak}d`;
}

export function textLength(text: string): number {
  return Array.from(text).length;
}

/** Pad to a display width, counting code points rather than UTF-16 units. */
export function padEnd(text: string, width: number): string {
  const length = textLength(text);
  return length >= width ? text : text + " ".repeat(width - length);
}

/** Cut to a width, ending with "~" when something was dropped. */
export function truncate(text: string, width: number): string {
  const chars = Array.from(text);
  if (chars.length <= width) return text;
  if (width <= 1) return "~".slice(0, Math.max(0, width));
  return `${chars.slice(0, width - 1).join("")}~`;
}

/** Quote a CSV field when it contains a comma, quote or newline. */
export function csvField(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}
