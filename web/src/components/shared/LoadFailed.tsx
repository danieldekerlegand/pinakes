import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** What stands where something could not be fetched: what it was, and a way to ask again. */
export function LoadFailed({ what, retry, className }: { what: string; retry: () => unknown; className?: string }) {
  return (
    <div role="alert" className={cn("flex flex-col items-center justify-center gap-3 p-8 text-center", className)}>
      <p>{what} could not be loaded.</p>
      <Button variant="outline" onClick={() => void retry()}>Try again</Button>
    </div>
  );
}
