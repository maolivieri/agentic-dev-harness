/**
 * Telegram Bot API — messenger channel for run notifications.
 *
 * Why Telegram: proactive messages are always allowed (no 24-hour window),
 * 4096 characters per message, no rate limit at this volume, and it works by
 * polling — the machine running the runner exposes nothing to the internet.
 *
 * One bot per persona (optional): a job whose persona is "Ada" is sent through
 * TELEGRAM_BOT_TOKEN_ADA when that variable is set, otherwise through the
 * default bot (TELEGRAM_BOT_TOKEN). The chat id (TELEGRAM_CHAT_ID) is the same
 * for every bot: it is the recipient.
 */
import { splitMessage } from "./format.js";

export interface TgBot {
  name: string; // "default" or the lower-case persona
  token: string;
  chatId: string;
}

const PERSONA_TOKEN_PREFIX = "TELEGRAM_BOT_TOKEN_";

export function defaultBot(): TgBot | null {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  return token && chatId ? { name: "default", token, chatId } : null;
}

/** The persona's own bot when configured; the default bot otherwise. */
export function botForPersona(persona?: string): TgBot | null {
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!chatId) return null;
  const key = (persona ?? "").trim().toLowerCase();
  const token = key ? process.env[PERSONA_TOKEN_PREFIX + key.toUpperCase()] : undefined;
  return token ? { name: key, token, chatId } : defaultBot();
}

/** Every configured bot: the default one plus each TELEGRAM_BOT_TOKEN_<PERSONA>. */
export function allBots(): TgBot[] {
  const bots: TgBot[] = [];
  const def = defaultBot();
  if (def) bots.push(def);
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!chatId) return bots;
  for (const [env, token] of Object.entries(process.env)) {
    if (!env.startsWith(PERSONA_TOKEN_PREFIX) || !token) continue;
    bots.push({ name: env.slice(PERSONA_TOKEN_PREFIX.length).toLowerCase(), token, chatId });
  }
  return bots;
}

const api = (bot: TgBot) => `https://api.telegram.org/bot${bot.token}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Convert the messenger dialect (*bold*, _italic_) to Telegram HTML.
 * Why HTML and not parse_mode Markdown: in Markdown a single stray asterisk
 * makes Telegram reject the WHOLE message with a 400. With escaped HTML the
 * parse never fails: a pair of * becomes <b>, a lone * stays literal.
 */
export function tgHtml(text: string): string {
  return (
    text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\*([^*\n]+)\*/g, "<b>$1</b>")
      // italic only for _ at word boundaries — snake_case and URLs stay intact
      .replace(/(?<![\w/])_([^_\n]+)_(?![\w])/g, "<i>$1</i>")
  );
}

/** Send one message as HTML; if Telegram still answers 400, resend as plain
 *  text — content matters more than looks. */
export async function sendTelegram(text: string, bot: TgBot | null = defaultBot()) {
  if (!bot) throw new Error("TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID not set");
  let lastErr: Error | undefined;
  for (const attempt of [
    { body: tgHtml(text).slice(0, 4096), parse_mode: "HTML" as const },
    { body: text.slice(0, 4096), parse_mode: undefined },
  ]) {
    const res = await fetch(`${api(bot)}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: bot.chatId,
        text: attempt.body,
        ...(attempt.parse_mode ? { parse_mode: attempt.parse_mode } : {}),
      }),
    });
    if (res.ok) return;
    lastErr = new Error(`Telegram(${bot.name}) ${res.status}: ${(await res.text()).slice(0, 200)}`);
    if (res.status !== 400) throw lastErr; // only a parse error (400) retries as plain text
  }
  throw lastErr;
}

/** Send the FULL content in parts of up to 4000 characters (limit: 4096). */
export async function sendTelegramFull(text: string, bot: TgBot | null = defaultBot()) {
  const parts = splitMessage(text, 4000);
  for (let i = 0; i < parts.length; i++) {
    await sendTelegram(parts[i], bot);
    if (i < parts.length - 1) await sleep(1000);
  }
}
