import { useId } from "react";

type Option<T> = { value: T; label: string };

/** One of a few, all of them in view: a radio group that looks like a row of pills. */
export function Choice<T extends string | number>({ title, options, value, onChange, disabled, oneRow }: {
  title: string; options: Option<T>[]; value: T; onChange: (value: T) => void; disabled?: boolean; /** On a phone, one row to slide along */ oneRow?: boolean;
}) {
  const name = useId();
  return (
    <fieldset disabled={disabled} className="min-w-0 max-w-full disabled:opacity-60">
      <legend className="mb-2 font-medium">{title}</legend>
      <div className={`flex gap-2 ${oneRow ? "max-sm:-mx-4 max-sm:overflow-x-auto max-sm:whitespace-nowrap max-sm:px-4 max-sm:py-1 sm:flex-wrap" : "flex-wrap"}`}>
        {options.map((option) => (
          <label key={option.value} className="relative cursor-pointer">
            <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} className="peer sr-only" />
            <span className="block rounded-full border border-input px-4 py-2 hover:border-primary peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background">
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
