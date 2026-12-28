import { useMemo, useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useVisualization } from '@/contexts/VisualizationContext';
import { type Branch, CLEARER, find, NOT_FAMILIES, outline } from '@/lib/visualization/family-outline';
import type { TreeNode } from '@/lib/visualization/types';

interface LanguageTreeViewProps {
  treeData: TreeNode[];
  onNodeClick?: (id: string, type: 'family' | 'language') => void;
}

const FEW = 40;
const FOUND = 60;
const n = (count: number) => count.toLocaleString('en');

/** Branches that head a tree of their own only because their family's record names no Glottolog id to join them by. */
const UNLINKED: Record<string, string> = { austronesian__malayo_polynesian: 'Austronesian', burm1265: 'Sino-Tibetan', sino_tibetan__kuki_chin_naga: 'Sino-Tibetan', bodi1256: 'Sino-Tibetan', brah1260: 'Sino-Tibetan', hima1249: 'Sino-Tibetan', east2557: 'Otomanguean' };
/** A few of its languages that a reader may have heard of. */
const HEARD_OF = new Set('eng spa hin rus swh yor zul ibo wol arb heb amh hau som ind msa tgl mri haw mlg fij mya bod tha lao tam tel kan mal fin hun est nav cre que aym grn nah nci yua mix zap khm vie kat tur kaz uzb mon jpn kor cmn yue eus'.split(' '));
const known = (node: TreeNode): string[] => {
  const found: string[] = [];
  const visit = ({ id, name, type, children }: TreeNode) => {
    if (type === 'language' && HEARD_OF.has(id)) found.push(name);
    children?.forEach(visit);
  };
  visit(node);
  return found.slice(0, 4);
};

/** The families of languages, largest first, each opening into its branches and its languages. */
export function LanguageTreeView({ treeData, onNodeClick }: LanguageTreeViewProps) {
  const { isLanguageSelected } = useVisualization();
  const { families, others, most } = useMemo(() => {
    const all = treeData.map(outline).sort((a, b) => b.languages - a.languages);
    const families = all.filter(({ node }) => !NOT_FAMILIES.has(node.name));
    return { families, others: all.filter(({ node }) => NOT_FAMILIES.has(node.name)), most: Math.max(1, ...all.map(({ languages }) => languages)) };
  }, [treeData]);
  // Until a reader opens or shuts one, the largest is open, to show what opening does
  const [touched, setTouched] = useState<Set<string> | null>(null);
  const open = touched ?? new Set(families.slice(0, 1).map(({ node }) => node.id));
  const [whole, setWhole] = useState<Set<string>>(new Set());
  const [typed, setTyped] = useState('');
  const text = typed.trim();
  const found = useMemo(() => (text.length > 1 ? find([...families, ...others], text) : []), [families, others, text]);

  const toggle = (id: string) => {
    const next = new Set(open);
    if (!next.delete(id)) next.add(id);
    setTouched(next);
  };
  /** Shut the search, and open the tree down to a family. */
  const reveal = (path: TreeNode[], id: string) => {
    setTouched(new Set([...open, ...path.map((node) => node.id), id]));
    setTyped('');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const row = document.getElementById(`family-${id}`);
      row?.scrollIntoView({ block: 'center' });
      row?.focus();
    }));
  };

  const languageButton = (node: TreeNode) => (
    <button type="button" onClick={() => onNodeClick?.(node.id, 'language')} className={`min-h-9 rounded px-2 py-1 text-left underline-offset-4 hover:underline ${isLanguageSelected(node.id) ? 'bg-highlight/15 font-medium' : ''}`}>
      {node.name}
    </button>
  );

  const row = ({ node, languages, branches, leaves }: Branch, depth: number) => {
    const top = depth === 0;
    const shut = !open.has(node.id);
    const shown = whole.has(node.id) ? leaves : leaves.slice(0, FEW);
    return (
      <li key={node.id}>
        <button
          type="button"
          id={`family-${node.id}`}
          aria-expanded={!shut}
          onClick={() => toggle(node.id)}
          // Each level steps in by its rule and its room, which its name gives up so that every bar starts at one line
          style={{ '--in': `calc(${depth} * (1.5rem + 1px))` } as React.CSSProperties}
          className="grid min-h-11 w-full grid-cols-[1.25rem_1fr_3rem] items-center gap-x-2 rounded px-1 text-left hover:bg-accent sm:grid-cols-[1.25rem_max(6rem,calc(18rem-var(--in)))_1fr_3rem]"
        >
          <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform motion-reduce:transition-none ${shut ? '' : 'rotate-90'}`} aria-hidden="true" />
          <span className={`min-w-0 break-words ${top ? 'font-serif text-lg' : ''}`}>{CLEARER[node.name] ?? node.name}
            {top && (UNLINKED[node.id] || known(node).length > 0) && <span className="block font-sans text-sm font-normal text-muted-foreground">{[UNLINKED[node.id] && `A branch of ${UNLINKED[node.id]}, not linked to it here yet`, known(node).join(', ')].filter(Boolean).join('. ')}</span>}
          </span>
          <span className="max-sm:order-last max-sm:col-span-2 max-sm:col-start-2 max-sm:mb-2 max-sm:-ml-[var(--in)]" aria-hidden="true">
            <span className={`block h-2 min-w-[2px] rounded-r ${top ? 'bg-primary' : 'bg-primary/50'}`} style={{ width: `calc(${languages / most} * var(--bar))` }} />
          </span>
          <span className="text-right text-sm tabular-nums text-muted-foreground">{n(languages)}<span className="sr-only">{languages === 1 ? ' language' : ' languages'}</span></span>
        </button>
        {!shut && (
          <div className="ml-3 border-l pb-2 pl-3">
            {branches.length > 0 && <ul>{branches.map((branch) => row(branch, depth + 1))}</ul>}
            {leaves.length > 0 && (
              <ul className="flex flex-wrap items-center gap-x-1 py-1 pl-6">
                {shown.map((leaf) => <li key={leaf.id}>{languageButton(leaf)}</li>)}
                {leaves.length > shown.length && <li><button type="button" onClick={() => setWhole(new Set([...whole, node.id]))} className="min-h-9 rounded border px-3 text-sm hover:bg-accent">{n(leaves.length - shown.length)} more</button></li>}
              </ul>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="h-full overflow-y-auto bg-background" data-testid="family-tree">
      <div className="mx-auto max-w-5xl px-4 py-6 [--bar:calc(100cqw-12rem)] [container-type:inline-size] sm:px-6 sm:[--bar:calc(100cqw-35rem)]">
        <p className="max-w-[65ch] text-muted-foreground">Languages that grew out of one older language form a family. Each bar shows how many languages a family has; open one to see its branches.</p>
        <div className="relative mt-4 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Find a language or a family" aria-label="Find a language or a family" className="h-11 pl-9" />
        </div>
        {text.length > 1 ? (
          <div className="mt-4" aria-live="polite">
            <p className="text-sm text-muted-foreground">{found.length === 0 ? `Nothing here is called “${text}”.` : `${n(found.length)} found${found.length > FOUND ? `, the first ${FOUND} shown` : ''}`}</p>
            <ul className="mt-2 border-t">
              {found.slice(0, FOUND).map(({ node, path }) => (
                <li key={`${node.type}-${node.id}`} className="border-b">
                  <button type="button" onClick={() => (node.type === 'family' ? reveal(path, node.id) : onNodeClick?.(node.id, 'language'))} className="block w-full px-2 py-2.5 text-left hover:bg-accent">
                    <span className="font-medium">{CLEARER[node.name] ?? node.name}</span>{node.type === 'family' && <span className="text-sm text-muted-foreground"> family</span>}
                    {path.length > 0 && <span className="block text-sm text-muted-foreground">{path.map(({ name }) => CLEARER[name] ?? name).join(' › ')}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <>
            {families.length + others.length === 0 && <p className="mt-6">No language matches what you chose above.</p>}
            <ul className="mt-4">{families.map((branch) => row(branch, 0))}</ul>
            {others.length > 0 && (
              <section className="mt-10">
                <h2 className="text-xl">Not families</h2>
                <p className="mb-2 max-w-[65ch] text-sm text-muted-foreground">These languages are kept together for another reason than a shared ancestor.</p>
                <ul>{others.map((branch) => row(branch, 0))}</ul>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
