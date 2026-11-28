import { useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { finishAuthCallback, type AuthFlow, type CallbackSession } from "./auth";

// Duplicate URL parameters are invalid. Normalize malformed arrays to a stable
// scalar so a Router re-render cannot start a new exchange for the same link.
const single = (value: string | string[] | undefined) => Array.isArray(value) ? undefined : value;
export function useAuthCallback(flow: AuthFlow) {
  const params = useLocalSearchParams();
  const [code, token_hash, type, error, error_code] = [params.code, params.token_hash, params.type, params.error, params.error_code].map(single);
  const malformed = [params.code, params.token_hash, params.type, params.error, params.error_code].some(Array.isArray);
  const key = JSON.stringify([flow, code, token_hash, type, error, error_code, malformed]);
  const [state, setState] = useState<{ key?: string; session?: CallbackSession; failure?: string }>({});
  useEffect(() => {
    let active = true;
    setState({});
    void finishAuthCallback(flow, { code, token_hash, type, error: malformed ? "invalid_link" : error, error_code }).then((session) => {
      if (active) setState({ key, session });
    }).catch((cause: unknown) => {
      if (active) setState({ key, failure: cause instanceof Error ? cause.message : "Unable to process this link." });
    });
    return () => { active = false; };
  }, [key, flow, code, token_hash, type, error, error_code, malformed]);
  return state.key === key ? state : {};
}
