import { useState, useEffect, useRef, useCallback } from 'react';

const DEBOUNCE_MS = 400;
const MAX_RETRIES = 2;

// Global save-status tracking for UI indicator
const saveListeners = new Set();
let globalSaveCount = 0;

function notifySaveStatus(delta) {
  globalSaveCount += delta;
  saveListeners.forEach(fn => fn(globalSaveCount));
}

export function useSaveStatus() {
  const [pending, setPending] = useState(globalSaveCount > 0);
  useEffect(() => {
    const listener = (count) => setPending(count > 0);
    saveListeners.add(listener);
    return () => saveListeners.delete(listener);
  }, []);
  return pending;
}

// Save to DB with retry — returns true on success, false on failure
async function saveToDb(key, value) {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(`/api/data/${key}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
      });
      if (res.ok) return true;
      console.warn(`Save ${key} attempt ${attempt + 1} failed: HTTP ${res.status}`);
      if (attempt < MAX_RETRIES) await new Promise(r => setTimeout(r, 500 * (attempt + 1)));
    } catch (err) {
      console.warn(`Save ${key} attempt ${attempt + 1} error:`, err);
      if (attempt < MAX_RETRIES) await new Promise(r => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  console.error(`Failed to save ${key} after ${MAX_RETRIES + 1} attempts`);
  return false;
}

export function usePersistedState(key, defaultValue) {
  // Initialize to null — we don't render real UI until DB loads
  const [state, setState] = useState(null);
  const [loaded, setLoaded] = useState(false);

  const debounceRef = useRef(null);
  const ready = useRef(false);
  const hasLoaded = useRef(false);
  const pendingRef = useRef(false);
  const skipInitialSave = useRef(true);
  const stateRef = useRef(state);
  stateRef.current = state;
  const keyRef = useRef(key);
  keyRef.current = key;

  // On mount: always load from DB (single source of truth)
  useEffect(() => {
    if (hasLoaded.current) return;
    hasLoaded.current = true;

    fetch(`/api/data/${key}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((serverData) => {
        // Merge defaults for objects (ensures new keys like personalLoans exist)
        const data = serverData ?? defaultValue;
        const merged = (data && typeof data === 'object' && !Array.isArray(data) && typeof defaultValue === 'object' && !Array.isArray(defaultValue))
          ? { ...defaultValue, ...data }
          : data;
        setState(merged);
        ready.current = true;
        setLoaded(true);
      })
      .catch((err) => {
        console.error(`Failed to load ${key}:`, err);
        // Only fall back to defaults if DB has no data (404), not on network errors
        // Do NOT set ready=true on failure — prevents saves with wrong data
      });
  }, []);

  // On change: save to DB after debounce (DB is the only persistent store)
  useEffect(() => {
    if (!ready.current) return;

    // Skip the save triggered by the initial setState from DB load
    if (skipInitialSave.current) {
      skipInitialSave.current = false;
      return;
    }

    pendingRef.current = true;
    notifySaveStatus(1);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      // Use stateRef to always save the latest value, not a stale closure
      saveToDb(key, stateRef.current).then((ok) => {
        pendingRef.current = false;
        notifySaveStatus(-1);
        if (!ok) {
          console.error(`SAVE FAILED for ${key} — data may be lost`);
        }
      });
    }, DEBOUNCE_MS);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        // Don't clear pendingRef here — the save is still needed,
        // it will be picked up by the flush on unload/visibilitychange
      }
    };
  }, [key, state]);

  // Flush pending saves on tab close, hide, or navigate away
  useEffect(() => {
    const flush = () => {
      if (pendingRef.current && ready.current) {
        // Cancel any pending debounce — we're saving now
        if (debounceRef.current) {
          clearTimeout(debounceRef.current);
          debounceRef.current = null;
        }
        const body = JSON.stringify(stateRef.current);
        navigator.sendBeacon(
          `/api/data/${keyRef.current}`,
          new Blob([body], { type: 'application/json' })
        );
        pendingRef.current = false;
      }
    };
    const onVisChange = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, []);

  // Call before making a user-initiated change to enable undo
  const snapshot = useCallback(() => {
    if (ready.current) {
      fetch(`/api/snapshot/${key}`, { method: 'POST' }).catch(() => {});
    }
  }, [key]);

  // Cancel any pending debounced save (used by undo to prevent overwrite)
  const cancelPending = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
      if (pendingRef.current) {
        pendingRef.current = false;
        notifySaveStatus(-1);
      }
    }
  }, []);

  // Return defaultValue for rendering until DB loads, but never save it
  const effectiveState = state ?? defaultValue;

  return [effectiveState, setState, snapshot, cancelPending, loaded];
}
