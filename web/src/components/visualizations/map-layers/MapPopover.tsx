import type { ReactNode } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { X } from 'lucide-react';
import { Button } from '../../ui/button';

interface MapPopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What the button shows. */
  button: ReactNode;
  buttonClassName?: string;
  title: string;
  /** Beside the title, before the close button. */
  actions?: ReactNode;
  side?: 'top' | 'bottom';
  /** Stays while the map is used, as a legend does. */
  stays?: boolean;
  children: ReactNode;
}

/** A panel of the map's controls: over every other control, inside the window, and scrolled if taller. */
export function MapPopover({ open, onOpenChange, button, buttonClassName = '', title, actions, side = 'top', stays, children }: MapPopoverProps) {
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>
        <Button variant="outline" size="sm" className={`bg-card shadow-lg ${buttonClassName}`} title={title}>
          {button}
        </Button>
      </Popover.Trigger>
      <Popover.Portal container={document.fullscreenElement as HTMLElement | null}>
        <Popover.Content
          side={side}
          align="start"
          sideOffset={8}
          collisionPadding={12}
          aria-label={title}
          onInteractOutside={stays ? (event) => event.preventDefault() : undefined}
          className="z-[1200] flex max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-1.5rem)] flex-col rounded-lg border bg-popover text-popover-foreground shadow-xl outline-none"
        >
          <div className="flex items-center justify-between gap-2 border-b py-1.5 pl-3 pr-1.5">
            <h3 className="text-base">{title}</h3>
            <div className="flex items-center gap-1">
              {actions}
              <Popover.Close asChild>
                <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label={`Close ${title}`}>
                  <X className="h-4 w-4" />
                </Button>
              </Popover.Close>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">{children}</div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
