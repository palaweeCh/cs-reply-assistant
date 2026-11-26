import { useCallback, useState } from "react";
import type { Politeness } from "../lib/politeness";

const KEY = "cs.replyPoliteness";

function read(): Politeness {
  try {
    return window.localStorage.getItem(KEY) === "krab" ? "krab" : "ka";
  } catch {
    return "ka";
  }
}

/** The CS agent's ค่ะ/ครับ choice, remembered on this device (a convenience; losing it is harmless). */
export function usePoliteness(): [Politeness, (value: Politeness) => void] {
  const [value, setValue] = useState<Politeness>(read);
  const update = useCallback((next: Politeness) => {
    setValue(next);
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // Storage blocked (private mode): the choice lasts for this page view only.
    }
  }, []);
  return [value, update];
}
