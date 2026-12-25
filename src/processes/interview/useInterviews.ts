import { useEffect, useState } from "react";
import { loadInterviews, type AllInterviews } from "./pastInterviews";

/** Your interviews, for the pages that show them. Empty until they're loaded. */
export function useInterviews() {
  const [all, setAll] = useState<AllInterviews>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    loadInterviews()
      .then(setAll)
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load your interviews"));
  }, []);
  return { all, error };
}
