/**
 * Share links: the studio's settings in the URL hash.
 *
 * The hash rather than the query, so the settings never reach a server log,
 * and a link is the settings only. It never carries the picture: a link opened
 * elsewhere shows the settings over the bundled sample until the reader drops
 * their own.
 *
 * The payload is base64url JSON under `s`, versioned by `v`. It carries the
 * active effect's params and not the others', which keeps a link short, and
 * the others come back as their defaults. Decoding goes through
 * `sanitizeSettings`, so a link from an older build, a hand-edited one or a
 * truncated paste reads as the defaults for whatever it got wrong.
 */

import type { EffectId } from "@/lib/effects";
import type { Params } from "@/lib/effects/effect";
import { type StudioSettings, sanitizeSettings } from "@/lib/studio-settings";

const VERSION = 1;
const KEY = "s";

interface Payload {
  v: number;
  e: EffectId;
  p: Params;
  c: string[];
  o: StudioSettings["output"];
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(encoded: string): string {
  const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return new TextDecoder().decode(
    Uint8Array.from(binary, (char) => char.charCodeAt(0)),
  );
}

/** The hash for a set of settings, including its `#`. */
export function encodeLink(settings: StudioSettings): string {
  const payload: Payload = {
    v: VERSION,
    e: settings.effect,
    p: settings.params[settings.effect],
    c: settings.palette,
    o: settings.output,
  };
  return `#${KEY}=${toBase64Url(JSON.stringify(payload))}`;
}

/**
 * The settings a hash carries, or null when it carries none. A hash that is
 * there but unreadable is also null, so the caller has one fallback.
 */
export function decodeLink(hash: string): StudioSettings | null {
  const value = new URLSearchParams(hash.replace(/^#/, "")).get(KEY);
  if (!value) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(fromBase64Url(value));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;

  const payload = parsed as Partial<Payload>;
  const effect = typeof payload.e === "string" ? payload.e : undefined;
  return sanitizeSettings({
    effect,
    params: effect ? { [effect]: payload.p } : {},
    palette: payload.c,
    output: payload.o,
  });
}
