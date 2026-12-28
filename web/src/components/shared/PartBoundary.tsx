import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

type Props = { children: ReactNode; /** What stands here, for the sentence that it could not be shown */ what?: string; /** What to keep above the message, where the part held the page's own header */ header?: ReactNode };

/** Keeps a part that cannot be fetched or drawn from taking the rest of the page with it. */
export class PartBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });

  render() {
    if (!this.state.failed) return this.props.children;
    const offline = !navigator.onLine;
    return (
      <>
      {this.props.header}
      <div role="alert" className="flex min-h-[60dvh] flex-col items-center justify-center gap-3 p-8 text-center">
        <h1 className="text-2xl">{this.props.what ?? "This page"} could not be shown</h1>
        <p className="max-w-md text-muted-foreground">
          {offline ? "You are offline, and it was not saved on this device. What you opened before is still here." : "Part of it did not arrive, or went wrong. Trying again often helps."}
        </p>
        {/* A file that failed once is not asked for again until the page is */}
        <Button variant="outline" onClick={() => window.location.reload()}>Try again</Button>
      </div>
      </>
    );
  }
}
