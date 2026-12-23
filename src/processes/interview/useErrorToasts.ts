import { useEffect } from "react";
import { useToast } from "../../app/providers/ToastProvider";

/** Shows errors nothing else caught, instead of losing them in the console. */
export function useErrorToasts() {
  const { addToast } = useToast();
  useEffect(() => {
    function handleError(event: ErrorEvent) {
      event.preventDefault();
      const message = event.message || "An unexpected error occurred";
      addToast({ title: "Error", message, variant: "error" });
    }

    function handleUnhandledRejection(event: PromiseRejectionEvent) {
      event.preventDefault();
      const reason = event.reason;
      const message =
        reason instanceof Error
          ? reason.message
          : typeof reason === "string"
            ? reason
            : "An unhandled error occurred";
      addToast({ title: "Error", message, variant: "error" });
    }

    window.addEventListener("error", handleError);
    window.addEventListener("unhandledrejection", handleUnhandledRejection);
    return () => {
      window.removeEventListener("error", handleError);
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    };
  }, [addToast]);
}
