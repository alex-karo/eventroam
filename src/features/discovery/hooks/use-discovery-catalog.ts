import { useCallback, useEffect, useRef, useState } from "react";
import type { DiscoveryCatalog } from "@/catalog/read/contracts";

export type CatalogStatus = "loading" | "ready" | "error";

export function useDiscoveryCatalog(initialCatalog: DiscoveryCatalog) {
  const [catalog, setCatalog] = useState(initialCatalog);
  const [status, setStatus] = useState<CatalogStatus>("loading");
  const latest = useRef(0);
  const load = useCallback(() => {
    const request = ++latest.current;
    return fetch("/api/discovery", { cache: "no-store" })
      .then((response) => {
        if (!response.ok) {
          throw new Error("Discovery is unavailable.");
        }
        return response.json() as Promise<DiscoveryCatalog>;
      })
      .then((next) => {
        if (request !== latest.current) {
          return;
        }
        setCatalog(next);
        setStatus("ready");
      })
      .catch(() => {
        if (request === latest.current) {
          setStatus("error");
        }
      });
  }, []);
  useEffect(() => {
    const catalogRequests = latest;
    let active = true;
    queueMicrotask(() => {
      if (active) {
        void load();
      }
    });
    return () => {
      active = false;
      ++catalogRequests.current;
    };
  }, [load]);
  function retry() {
    setStatus("loading");
    return load();
  }
  return { catalog, status, retry };
}
