import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FocusBackContent } from "./dialog";

export interface DetailDrawerProps {
  /** Whether the drawer is open */
  isOpen: boolean;
  /** Called when the drawer should close (overlay click, close button, Escape) */
  onClose: () => void;
  /** Width of the drawer panel. Defaults to "md" (384px / w-96) */
  width?: "sm" | "md" | "lg" | "xl" | "full";
  /** Optional className for the panel container */
  className?: string;
  /** What the panel is about, for those who cannot see it */
  label?: string;
  children: React.ReactNode;
}

const WIDTH_CLASSES: Record<NonNullable<DetailDrawerProps["width"]>, string> = {
  sm: "w-80 max-w-full",
  md: "w-96 max-w-full",
  lg: "w-[700px] max-w-full",
  xl: "w-[900px] max-w-full",
  full: "w-full",
};

export function DetailDrawer({
  isOpen,
  onClose,
  width = "md",
  className,
  label,
  children,
}: DetailDrawerProps) {
  // Above the whole page, or above whatever is in full screen: a map stacks its controls inside itself
  return (
    <DialogPrimitive.Root open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal container={document.fullscreenElement as HTMLElement | null}>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50" data-testid="detail-drawer-overlay" />
        <FocusBackContent
          className={cn("fixed right-0 top-0 z-50 flex h-full flex-col overflow-hidden bg-card shadow-xl focus:outline-none", WIDTH_CLASSES[width], className)}
          aria-label={label}
          aria-labelledby={undefined}
          aria-describedby={undefined}
          data-testid="detail-drawer-panel"
        >
          {children}
        </FocusBackContent>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export interface DetailDrawerHeaderProps {
  /** Icon element (e.g. <Landmark className="h-6 w-6" />) */
  icon?: React.ReactNode;
  /** Main title */
  title: React.ReactNode;
  /** Subtitle below the title */
  subtitle?: React.ReactNode;
  /** Close handler - renders close button when provided */
  onClose?: () => void;
  /** Additional content rendered below the title row (filters, controls, etc.) */
  children?: React.ReactNode;
  /** Optional className */
  className?: string;
}

export function DetailDrawerHeader({
  icon,
  title,
  subtitle,
  onClose,
  children,
  className,
}: DetailDrawerHeaderProps) {
  return (
    <div
      className={cn(
        "px-6 py-4 border-b flex-shrink-0",
        "border-border",
        className,
      )}
      data-testid="detail-drawer-header"
    >
      <div className="flex justify-between items-start">
        <div className="flex items-center space-x-3">
          {icon}
          <div>
            <DialogPrimitive.Title className="text-2xl text-foreground">
              {title}
            </DialogPrimitive.Title>
            {subtitle && (
              <p className="text-sm text-muted-foreground">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        {onClose && (
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close" data-testid="detail-drawer-close">
            <X className="h-5 w-5" />
          </Button>
        )}
      </div>
      {children}
    </div>
  );
}

export interface DetailDrawerContentProps {
  children: React.ReactNode;
  /** Optional className */
  className?: string;
}

export function DetailDrawerContent({
  children,
  className,
}: DetailDrawerContentProps) {
  return (
    <div
      className={cn("flex-1 overflow-y-auto p-6", className)}
      data-testid="detail-drawer-content"
    >
      {children}
    </div>
  );
}

export interface DetailDrawerFooterProps {
  children: React.ReactNode;
  /** Optional className */
  className?: string;
}

export function DetailDrawerFooter({
  children,
  className,
}: DetailDrawerFooterProps) {
  return (
    <div
      className={cn(
        "flex-shrink-0 border-t border-border px-6 py-4",
        className,
      )}
      data-testid="detail-drawer-footer"
    >
      {children}
    </div>
  );
}
