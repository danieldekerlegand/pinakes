import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/lib/page-titles";
import { cn } from "@/lib/utils";

/** What stands where something could not be fetched: what it was, and a way to ask again. `page` when it stands for the whole page, which it then names. */
export function LoadFailed({ what, retry, className, page }: { what: string; retry: () => unknown; className?: string; page?: boolean }) {
  const title = usePageTitle();
  return (
    <div role="alert" className={cn("flex flex-col items-center justify-center gap-3 p-8 text-center", page && "min-h-[60dvh]", className)}>
      {page && <h1 className="text-3xl">{title}</h1>}
      <p>{what} could not be loaded.</p>
      <Button variant="outline" onClick={() => void retry()}>Try again</Button>
    </div>
  );
}
