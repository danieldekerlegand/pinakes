import { X } from 'lucide-react';
import { languageName } from '@/lib/language-name';
import { type Choice, LanguagePicker } from './LanguagePicker';

/** A few languages side by side: each can be taken away, and more added up to a limit. */
export function LanguageSet({ languages, chosen, onChange, most }: { languages: Choice[]; chosen: string[]; onChange: (ids: string[]) => void; most: number }) {
  const name = (id: string) => languages.find((language) => language.id === id)?.name ?? languageName(id);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ul className="contents" aria-label="Languages compared">
        {chosen.map((id) => (
          <li key={id} className="flex min-h-11 items-center gap-1 rounded-md border bg-card pl-3 font-medium">
            {name(id)}
            <button type="button" disabled={chosen.length <= 2} onClick={() => onChange(chosen.filter((other) => other !== id))} aria-label={`Take away ${name(id)}`} className="flex h-11 w-9 items-center justify-center rounded-md text-muted-foreground hover:text-foreground disabled:invisible">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {chosen.length < most && (
        <div className="w-48">
          <LanguagePicker label="Add a language" fallback="Add a language" languages={languages.filter(({ id }) => !chosen.includes(id))} value="" onChange={(id) => onChange([...chosen, id])} />
        </div>
      )}
    </div>
  );
}
