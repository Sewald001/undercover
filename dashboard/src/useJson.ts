import { useCallback, useEffect, useState } from "react";
import { getJson } from "./api";

export interface Loaded<T> {
  data: T | undefined;
  failed: boolean;
  reload: () => void;
}

/** Load JSON from the API, and again every refreshMs if given. */
export function useJson<T>(path: string, refreshMs?: number): Loaded<T> {
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);

  const reload = useCallback(() => {
    getJson<T>(path).then(
      (value) => {
        setData(value);
        setFailed(false);
      },
      () => {
        setFailed(true);
      },
    );
  }, [path]);

  useEffect(() => {
    reload();
    if (refreshMs === undefined) return;
    const timer = setInterval(reload, refreshMs);
    return () => {
      clearInterval(timer);
    };
  }, [reload, refreshMs]);

  return { data, failed, reload };
}
