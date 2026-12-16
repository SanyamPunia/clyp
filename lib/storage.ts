/**
 * Draft persistence, so a reload does not discard the work.
 *
 * The media goes to IndexedDB rather than localStorage. A data URL of a full
 * page capture runs to tens of megabytes and localStorage caps at roughly five
 * per origin, so large screenshots would throw QuotaExceededError. A video is
 * larger again and is stored as a Blob, which IndexedDB takes directly. The
 * style options are a few hundred bytes and stay in localStorage.
 *
 * Every call swallows its errors and reports absence instead. Storage is
 * unavailable in a private window and can be switched off entirely, and
 * neither is a reason to break the editor.
 */

import type { FadeRegion } from "@/lib/clip-fade";
import type { ZoomRegion } from "@/lib/clip-zoom";
import type { LegacyEdit, Piece } from "@/lib/clip-pieces";
import type { Look } from "@/lib/looks";
import type { Mark } from "@/lib/marks";
import type { MediaKind, StyleOptions } from "@/types/screenshot";

const DB_NAME = "clyp";
const DB_VERSION = 1;
const STORE = "draft";
const MEDIA_KEY = "image";
const EDITS_KEY = "edits";
const MOTION_KEY = "motion";
const MARKS_KEY = "marks";
const STYLE_KEY = "clyp:style";
const LOOKS_KEY = "clyp:looks";
const STUDIO_KEY = "clyp:studio";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest
): Promise<T | null> {
  if (typeof indexedDB === "undefined") return null;

  try {
    const db = await openDatabase();
    return await new Promise<T | null>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = run(transaction.objectStore(STORE));
      request.onsuccess = () => resolve(request.result as T);
      request.onerror = () => reject(request.error);
      transaction.oncomplete = () => db.close();
    });
  } catch {
    return null;
  }
}

export interface StoredMedia {
  kind: MediaKind;
  /** A data URL for an image, the file itself for a video. */
  payload: string | Blob;
  /** The dropped file's name, so a restored draft still names its export. */
  name?: string;
  /**
   * A soundtrack's file, kept because it is an asset the user supplied rather
   * than an edit on one. Where it was placed is not kept, the same call the
   * trim makes: writing that would rewrite both Blobs on every drag.
   */
  audio?: Blob;
  audioName?: string;
}

/**
 * Reads the draft, tolerating the shape the old build wrote.
 *
 * Before videos this key held a bare data URL string. Anyone with a draft open
 * across the upgrade has one of those, and treating it as an image is both
 * correct and cheaper than a migration: there is one key and one meaning for
 * the legacy value.
 */
export async function readMedia(): Promise<StoredMedia | null> {
  const stored = await withStore<StoredMedia | string>("readonly", (store) =>
    store.get(MEDIA_KEY),
  );

  if (!stored) return null;
  if (typeof stored === "string") return { kind: "image", payload: stored };
  return stored;
}

export async function writeMedia(media: StoredMedia): Promise<void> {
  await withStore("readwrite", (store) => store.put(media, MEDIA_KEY));
}

export async function deleteMedia(): Promise<void> {
  await withStore("readwrite", (store) => store.delete(MEDIA_KEY));
}

/**
 * The edits made on a clip: the cut, the rate, the zooms, and where the
 * soundtrack sits. A few hundred bytes, under a key of their own.
 *
 * They were not stored at all at first, because the only record held the Blob
 * and rewriting forty megabytes on every drag of a handle was out of the
 * question. A second key costs nothing to rewrite, so the edits can follow
 * every change on a short debounce and the Blob is never touched.
 *
 * `of` names the clip they belong to. A restore applies them only when the
 * restored clip matches, so edits made on one file never cut a different one.
 */
export interface StoredEdits extends Partial<LegacyEdit> {
  of: { name?: string; width: number; height: number; duration: number };
  /**
   * The pieces in play order. Absent in a record written before pieces had an
   * order, which holds the legacy `trim`, `cuts` and `splits` instead and is
   * read through `fromLegacy`.
   */
  pieces?: Piece[];
  speed: number;
  zooms: ZoomRegion[];
  /** Fades. Absent in a record written before they existed. */
  fades?: FadeRegion[];
  /** The laid track's placement. Absent when there is no track. */
  soundtrack?: { offset: number; start: number; end: number };
}

export async function readEdits(): Promise<StoredEdits | null> {
  return withStore<StoredEdits>("readonly", (store) => store.get(EDITS_KEY));
}

export async function writeEdits(edits: StoredEdits): Promise<void> {
  await withStore("readwrite", (store) => store.put(edits, EDITS_KEY));
}

export async function deleteEdits(): Promise<void> {
  await withStore("readwrite", (store) => store.delete(EDITS_KEY));
}

/**
 * The clip's motion track, under a key of its own.
 *
 * Derived from the file rather than an edit on it, but reading it is the one
 * heavy thing in the editor, about a minute for a ten minute clip, and it is
 * asked for explicitly. Storing it means a reload never asks again. It is
 * three floats a frame, under half a megabyte for the longest clip allowed, and
 * it names the clip the same way the edits do.
 */
export interface StoredMotion {
  of: StoredEdits["of"];
  samples: Float32Array;
  /** Absent in a record written before clicks were read. */
  clicks?: Float32Array;
}

export async function readMotion(): Promise<StoredMotion | null> {
  return withStore<StoredMotion>("readonly", (store) => store.get(MOTION_KEY));
}

export async function writeMotion(motion: StoredMotion): Promise<void> {
  await withStore("readwrite", (store) => store.put(motion, MOTION_KEY));
}

export async function deleteMotion(): Promise<void> {
  await withStore("readwrite", (store) => store.delete(MOTION_KEY));
}

/**
 * The marks drawn on the picture, under a key of their own.
 *
 * An image has no edits record, and marks belong to images as much as to
 * clips, so they do not ride the edits key. `of` names the picture by its name
 * and size, so marks made on one screenshot never land on another.
 */
export interface StoredMarks {
  of: { name?: string; width: number; height: number };
  marks: Mark[];
}

export async function readMarks(): Promise<StoredMarks | null> {
  return withStore<StoredMarks>("readonly", (store) => store.get(MARKS_KEY));
}

export async function writeMarks(marks: StoredMarks): Promise<void> {
  await withStore("readwrite", (store) => store.put(marks, MARKS_KEY));
}

export async function deleteMarks(): Promise<void> {
  await withStore("readwrite", (store) => store.delete(MARKS_KEY));
}

/**
 * Saved looks, beside the style in localStorage. A look is a style, a few
 * hundred bytes, and a list of them is a convenience for this browser rather
 * than something a draft needs.
 */
export function readLooks(): Look[] {
  try {
    const raw = localStorage.getItem(LOOKS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed)
      ? parsed.filter(
          (l): l is Look =>
            typeof l?.id === "string" &&
            typeof l?.name === "string" &&
            typeof l?.style === "object",
        )
      : [];
  } catch {
    return [];
  }
}

export function writeLooks(looks: Look[]): void {
  try {
    localStorage.setItem(LOOKS_KEY, JSON.stringify(looks));
  } catch {
    // Nothing to do. The looks just do not outlive this page.
  }
}

/**
 * Merged over the caller's defaults, so a stored object written by an older
 * build cannot leave a field undefined.
 */
export function readStyle(defaults: StyleOptions): StyleOptions {
  try {
    const raw = localStorage.getItem(STYLE_KEY);
    if (!raw) return defaults;

    const parsed = JSON.parse(raw) as Partial<StyleOptions>;
    return {
      ...defaults,
      ...parsed,
      imageCorners: { ...defaults.imageCorners, ...parsed.imageCorners },
    };
  } catch {
    return defaults;
  }
}

export function writeStyle(style: StyleOptions): void {
  try {
    localStorage.setItem(STYLE_KEY, JSON.stringify(style));
  } catch {
    // Nothing to do. The editor works, the next reload just starts fresh.
  }
}

/**
 * The studio's last settings, beside the editor's style and in the same way:
 * a few hundred bytes, read back through the caller's own sanitizer, since an
 * older build may have written a shape this one does not know.
 */
export function readStudio(): unknown {
  try {
    const raw = localStorage.getItem(STUDIO_KEY);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

export function writeStudio(settings: unknown): void {
  try {
    localStorage.setItem(STUDIO_KEY, JSON.stringify(settings));
  } catch {
    // Nothing to do. The studio works, the next visit starts from defaults.
  }
}
