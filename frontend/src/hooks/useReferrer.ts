import {useCallback, useEffect, useState} from "react";
import {getAddress, isAddress, type Address} from "viem";

const KEY = "presale.ref";

/** Parrain proposé via le lien `?ref=0x…`, mémorisé dans le navigateur pour les visites suivantes. */
export function useReferrer(): {referrer?: Address; clear: () => void} {
  const [referrer, setReferrer] = useState<Address>();

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("ref");
    if (fromUrl && isAddress(fromUrl)) {
      const address = getAddress(fromUrl);
      setReferrer(address);
      try {
        localStorage.setItem(KEY, address);
      } catch {
        /* stockage indisponible */
      }
      return;
    }
    try {
      const saved = localStorage.getItem(KEY);
      if (saved && isAddress(saved)) setReferrer(getAddress(saved));
    } catch {
      /* stockage indisponible */
    }
  }, []);

  const clear = useCallback(() => {
    setReferrer(undefined);
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* stockage indisponible */
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("ref");
    window.history.replaceState(null, "", url);
  }, []);

  return {referrer, clear};
}
