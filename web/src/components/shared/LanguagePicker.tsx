import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { ChevronsUpDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command';

export type Choice = { id: string; name: string };
/** As many as can be read; typing brings up the rest. */
const SHOWN = 60;

/** With no list to look in, whether it is still to come, did not come, or holds nothing. */
function NoList() {
  const client = useQueryClient();
  const coming = useIsFetching() > 0;
  const lost = { predicate: ({ state }: { state: { status: string } }) => state.status === 'error' };
  if (coming) return <span role="status">Loading the list</span>;
  if (client.getQueryCache().findAll(lost).length === 0) return 'There is nothing on record to choose from.';
  return <span role="alert">The list could not be loaded. <button type="button" className="font-medium text-primary underline" onClick={() => void client.refetchQueries(lost)}>Try again</button></span>;
}

/** One language out of a thousand, found by typing. */
export function LanguagePicker({ label, what = 'language', languages, value, fallback, onChange, color }: { label: string; /** What is being chosen, when not a language */ what?: string; languages: Choice[]; value: string; /** What to call a value that is not among the languages */ fallback?: string; onChange: (id: string) => void; color?: string }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const found = useMemo(() => {
    const text = typed.trim().toLowerCase();
    if (!text) return languages;
    const starts = (name: string) => Number(!name.toLowerCase().startsWith(text));
    return languages.filter(({ id, name }) => name.toLowerCase().includes(text) || id === text).sort((a, b) => starts(a.name) - starts(b.name));
  }, [languages, typed]);
  const chosen = languages.find(({ id }) => id === value)?.name ?? fallback ?? 'Choose a language';
  return (
    <Popover open={open} onOpenChange={(now) => { setOpen(now); setTyped(''); }}>
      <PopoverTrigger aria-label={`${label}: ${chosen}`} className="flex min-h-11 w-full items-center gap-2 rounded-md border border-input bg-background px-3 text-left font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
        {color && <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />}
        <span className="min-w-0 flex-1 truncate">{chosen}</span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent aria-label={label} align="start" className="w-72 max-w-[calc(100vw-2rem)] p-0">
        <Command shouldFilter={false}>
          <CommandInput placeholder={`Find a ${what}`} value={typed} onValueChange={setTyped} />
          <CommandList>
            <CommandEmpty>{languages.length === 0 ? <NoList /> : `No ${what} of that name is on record here.`}</CommandEmpty>
            {found.slice(0, SHOWN).map(({ id, name }) => (
              <CommandItem key={id} value={id} onSelect={() => { onChange(id); setOpen(false); }}>{name}</CommandItem>
            ))}
            {found.length > SHOWN && <p className="px-3 py-2 text-xs text-muted-foreground">And {(found.length - SHOWN).toLocaleString('en')} more: type to find one.</p>}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
