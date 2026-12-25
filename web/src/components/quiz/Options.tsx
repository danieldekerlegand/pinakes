import { Check, X } from "lucide-react";
import { useId } from "react";

/** The answers to choose from. Once `right` is given, it is marked, and so is a wrong choice. */
export function Options({ question, options, chosen, onChoose, right }: {
  question: string; options: string[]; chosen: number | null; onChoose: (index: number) => void; right: number | null;
}) {
  const name = useId();
  return (
    <fieldset disabled={right !== null}>
      <legend className="sr-only">{question}</legend>
      <div className="space-y-2">
        {options.map((option, i) => {
          const verdict = right === null ? null : i === right ? "right" : i === chosen ? "wrong" : "other";
          return (
            <label key={option} data-testid={`quiz-option-${i}`} className={verdict ? "block" : "block cursor-pointer"}>
              <input type="radio" name={name} checked={chosen === i} onChange={() => onChoose(i)} className="peer sr-only" />
              <span className={`flex min-h-14 items-center gap-3 rounded-lg border px-4 py-3 text-lg leading-snug peer-focus-visible:ring-2 peer-focus-visible:ring-ring ${
                verdict === "right" ? "border-success bg-success/10"
                : verdict === "wrong" ? "border-destructive bg-destructive/10"
                : verdict === "other" ? "text-muted-foreground"
                : "bg-card hover:border-primary peer-checked:border-primary peer-checked:bg-primary/10"}`}>
                <span className="flex-1">{option}</span>
                {verdict === "right" && <Check className="h-5 w-5 shrink-0 text-success" aria-label="The right answer" />}
                {verdict === "wrong" && <X className="h-5 w-5 shrink-0 text-destructive" aria-label="Your answer" />}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
