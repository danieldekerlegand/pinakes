import type { Language } from "@contracts/types";
import { useQuery } from "@tanstack/react-query";

/** Says that the list of languages did not come, on a page that can do without it, and asks for it again. */
export function NamesMissing({ what = "Some names of languages" }: { what?: string }) {
  // Without `retryOnMount` it would ask again by being shown, and take itself away
  const { isError, refetch } = useQuery<Language[]>({ queryKey: ["/api/languages"], staleTime: Infinity, retryOnMount: false });
  if (!isError) return null;
  return (
    <p role="alert" className="mt-4 rounded-md border border-warning/50 px-3 py-2 text-sm">
      {what} could not be loaded. <button type="button" className="underline" onClick={() => void refetch()}>Try again</button>
    </p>
  );
}
