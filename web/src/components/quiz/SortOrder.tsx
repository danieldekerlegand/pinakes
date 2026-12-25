import { ArrowDown, ArrowUp, Check, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Names to drag, or to step up and down, into order. Once `right` is given, each says whether it is in its place. */
export function SortOrder({ items, onChange, right }: { items: string[]; onChange: (items: string[]) => void; right: string[] | null }) {
  const [dragged, setDragged] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const move = (item: string, to: number) => {
    if (to < 0 || to >= items.length) return;
    const rest = items.filter((each) => each !== item);
    onChange([...rest.slice(0, to), item, ...rest.slice(to)]);
    setSaid(`${item} is now number ${to + 1} of ${items.length}`);
  };
  return (
    <>
      <ol className="space-y-2">
        {items.map((item, i) => {
          const placed = right && right[i] === item;
          return (
            <li
              key={item}
              draggable={!right}
              onDragStart={() => setDragged(item)}
              onDragOver={(event) => {
                event.preventDefault();
                if (dragged && dragged !== item) move(dragged, i);
              }}
              onDragEnd={() => setDragged(null)}
              className={`flex min-h-14 items-center gap-3 rounded-lg border py-1.5 pl-4 pr-2 text-lg leading-snug ${
                right ? (placed ? "border-success bg-success/10" : "border-destructive bg-destructive/10")
                : `cursor-grab bg-card active:cursor-grabbing ${dragged === item ? "border-primary bg-primary/10" : ""}`}`}
            >
              <span className="w-5 shrink-0 tabular-nums text-muted-foreground">{i + 1}</span>
              <span className="flex-1">{item}</span>
              {!right && (
                <>
                  <Button variant="ghost" size="icon" aria-label={`Move ${item} up`} disabled={i === 0} onClick={() => move(item, i - 1)}><ArrowUp /></Button>
                  <Button variant="ghost" size="icon" aria-label={`Move ${item} down`} disabled={i === items.length - 1} onClick={() => move(item, i + 1)}><ArrowDown /></Button>
                </>
              )}
              {right && (placed
                ? <Check className="mr-2 h-5 w-5 shrink-0 text-success" aria-label="In its place" />
                : <X className="mr-2 h-5 w-5 shrink-0 text-destructive" aria-label={`Belongs at number ${right.indexOf(item) + 1}`} />)}
            </li>
          );
        })}
      </ol>
      <p className="sr-only" aria-live="polite">{said}</p>
    </>
  );
}
