import { useCallback, useState } from "react";
import { initialViewState, viewStateFor, type ViewState } from "@/state/viewState";

export function useViewState() {
  const [state, setState] = useState<ViewState>(initialViewState);

  const begin = useCallback((refresh = false) => {
    setState((current) => viewStateFor(refresh ? "refresh-start" : "load-start", current));
  }, []);

  const succeed = useCallback((refresh = false) => {
    setState((current) => viewStateFor(refresh ? "refresh-success" : "load-success", current));
  }, []);

  const fail = useCallback((message: string) => {
    setState((current) => viewStateFor("error", current, message));
  }, []);

  return { state, begin, succeed, fail };
}
