"use client";

import { useCallback, useEffect, useState } from "react";

import { type EditHistory, useEditHistory } from "@/components/use-edit-history";
import { readStudio, writeStudio } from "@/lib/storage";
import { decodeLink } from "@/lib/studio-link";
import {
  DEFAULT_SETTINGS,
  type StudioSettings,
  sanitizeSettings,
} from "@/lib/studio-settings";

/**
 * The studio's settings, where they come from and where they go.
 *
 * On load a share link wins, then what this browser stored last, then the
 * defaults. A link is read once and taken off the address bar, so a reload
 * after changing something keeps the change rather than reapplying the link
 * over it.
 *
 * Read inside a promise rather than the effect body, for the reason the
 * editor's restore gives: the server has neither the hash nor localStorage,
 * so a render-time read would break hydration. Nothing is written until the
 * read has run, or the first render would store the defaults over the last
 * session.
 *
 * Undo is the editor's own history, watching the settings: a slider drag
 * settles into one entry rather than one per frame of it.
 */
export function useStudioSettings(): {
  settings: StudioSettings;
  update: (change: (current: StudioSettings) => StudioSettings) => void;
  history: EditHistory;
  /** Whether the settings came from a share link. */
  fromLink: boolean;
} {
  const [settings, setSettings] = useState<StudioSettings>(DEFAULT_SETTINGS);
  const [restored, setRestored] = useState(false);
  const [fromLink, setFromLink] = useState(false);

  useEffect(() => {
    void Promise.resolve().then(() => {
      const linked = decodeLink(window.location.hash);
      if (linked) {
        setSettings(linked);
        setFromLink(true);
        const { pathname, search } = window.location;
        window.history.replaceState(null, "", pathname + search);
      } else {
        const stored = readStudio();
        if (stored) setSettings(sanitizeSettings(stored));
      }
      setRestored(true);
    });
  }, []);

  useEffect(() => {
    if (restored) writeStudio(settings);
  }, [settings, restored]);

  const history = useEditHistory({
    state: settings,
    restore: setSettings,
    enabled: restored,
  });

  const update = useCallback(
    (change: (current: StudioSettings) => StudioSettings) => setSettings(change),
    [],
  );

  return { settings, update, history, fromLink };
}
