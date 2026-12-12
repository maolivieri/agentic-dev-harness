import { marked } from "marked";

/** Email via the Resend REST API. Agent output is markdown; it is rendered to
 *  readable HTML (bordered tables, monospace code) with the markdown kept as
 *  the plain-text fallback. */

const CSS = `
  body { font-family: -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
         font-size: 15px; line-height: 1.55; color: #1e293b; margin: 0; }
  .wrap { max-width: 680px; margin: 0 auto; padding: 20px; }
  h1, h2, h3 { color: #0f172a; margin: 1.2em 0 .4em; line-height: 1.25; }
  h1 { font-size: 1.35em; } h2 { font-size: 1.2em; } h3 { font-size: 1.05em; }
  table { border-collapse: collapse; width: 100%; margin: .8em 0; font-size: 14px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 10px; text-align: left; }
  th { background: #f1f5f9; }
  tr:nth-child(even) td { background: #f8fafc; }
  code { background: #f1f5f9; border-radius: 4px; padding: 1px 5px;
         font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 13px; }
  pre { background: #0f172a; color: #e2e8f0; border-radius: 8px; padding: 12px 14px;
        overflow-x: auto; font-size: 13px; }
  pre code { background: none; color: inherit; padding: 0; }
  blockquote { border-left: 3px solid #94a3b8; margin: .8em 0; padding: 2px 14px;
               color: #475569; }
  hr { border: none; border-top: 1px solid #e2e8f0; margin: 1.4em 0; }
  a { color: #2563eb; }
  .footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid #e2e8f0;
            font-size: 12px; color: #94a3b8; }
`;

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_TO);
}

export function renderHtml(markdown: string, now = new Date()): string {
  const body = marked.parse(markdown, { gfm: true, breaks: true }) as string;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${CSS}</style></head>
<body><div class="wrap">
${body}
<div class="footer">agentic-dev-harness runner · ${now.toISOString()}</div>
</div></body></html>`;
}

export async function sendEmail(subject: string, markdown: string) {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.EMAIL_TO;
  if (!key || !to) throw new Error("RESEND_API_KEY / EMAIL_TO not set");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM ?? "Runner <onboarding@resend.dev>",
      to: [to],
      subject,
      html: renderHtml(markdown),
      text: markdown, // fallback for clients without HTML
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}
