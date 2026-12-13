import { useEffect, useState } from "react";

const SEARCH_DELAY_MS = 300;

/** The text, once someone stops typing. */
export function useDelayed(text: string) {
  const [delayed, setDelayed] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(text), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return delayed;
}
