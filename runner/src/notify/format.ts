/** Formatting shared by messenger channels (Telegram today). */

/**
 * Convert agent markdown to the messenger dialect: **x** → *x* (bold),
 * headings become bold lines, list items become •, links become
 * "text (url)", inline code loses its backticks, blockquotes become italic,
 * horizontal rules become a thin line, and tables become "a · b · c" rows
 * (header in bold, data rows with •).
 */
export function messengerFormat(md: string): string {
  const lines = md.split("\n");
  const isTableRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
  const isTableSep = (l: string) => /^\s*\|[-\s|:]+\|\s*$/.test(l);
  const cells = (l: string) =>
    l.replace(/^\s*\||\|\s*$/g, "").split("|").map((c) => c.trim());

  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (isTableSep(l)) continue; // table separator
    if (/^\s*```/.test(l)) continue; // code fence
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l)) {
      out.push("━━━━━━━━━━"); // horizontal rule
      continue;
    }
    let s = l.replace(/^#+\s*(.+)$/, "*$1*"); // heading → bold
    s = s.replace(/^>\s?(.*)$/, "_$1_"); // blockquote → italic
    if (isTableRow(s)) {
      const isHeader = isTableSep(lines[i + 1] ?? "");
      const joined = cells(s)
        .map((c) => c.replace(/\*\*(.+?)\*\*/g, "$1"))
        .join(" · ");
      s = isHeader ? `*${joined}*` : `• ${joined}`;
    }
    s = s
      .replace(/\*\*(.+?)\*\*/g, "*$1*") // ** → *
      .replace(/__(.+?)__/g, "*$1*")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)") // link
      .replace(/`([^`]+)`/g, "$1") // inline code
      .replace(/^(\s*)[-*]\s+/, "$1• "); // list item → •
    out.push(s);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Split text into parts of at most `max` characters, breaking on lines.
 *  A single line longer than `max` is cut hard. */
export function splitMessage(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const chunks: string[] = [];
  let buf = "";
  for (const line of text.split("\n")) {
    const candidate = buf ? `${buf}\n${line}` : line;
    if (candidate.length <= max) {
      buf = candidate;
      continue;
    }
    if (buf) chunks.push(buf);
    buf = line;
    while (buf.length > max) {
      chunks.push(buf.slice(0, max));
      buf = buf.slice(max);
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks;
}
