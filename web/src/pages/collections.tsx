import { LoadFailed } from "@/components/shared/LoadFailed";
import { useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { ArrowLeft, ArrowRight, Check, Copy, Trash2, Pencil } from "lucide-react";
import { AddRecords, CollectionItems } from "@/components/collections/CollectionItems";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  useAddToCollection, useCollection, useCollections, useCreateCollection, useDeleteCollection, useRemoveFromCollection, useSharedCollection, useUpdateCollection,
} from "@/hooks/use-collections";
import { useToast } from "@/hooks/use-toast";
import { collectionShareUrl, type Collection, type CollectionEntityRef } from "@/lib/collections";

const PAGE = "page [&>*]:max-w-3xl";
const held = (n: number) => (n === 0 ? "Nothing in it yet" : n === 1 ? "One record" : `${n} records`);

/** One to begin from, so that a first visitor sees what a collection is for. */
const STARTER: { title: string; description: string; items: CollectionEntityRef[] } = {
  title: "The first scripts",
  description: "Signs pressed in clay, cut in stone and scratched on bone.",
  items: [
    { type: "writing-system", id: "ws_026", name: "Cuneiform (Sumero-Akkadian)" },
    { type: "writing-system", id: "ws_027", name: "Egyptian Hieroglyphs" },
    { type: "writing-system", id: "ws_052", name: "Oracle Bone Script" },
  ],
};

const Loading = () => (
  <div className={PAGE} role="status" aria-label="Loading">
    <div className="h-10 w-64 animate-pulse rounded bg-muted" />
    <div className="mt-8 h-48 animate-pulse rounded-lg bg-muted" />
  </div>
);
const Missing = ({ children }: { children: React.ReactNode }) => (
  <div className={PAGE}>
    <h1 className="text-4xl">There is no such collection</h1>
    <p className="mt-2 text-lg text-muted-foreground">{children}</p>
    <Button asChild variant="outline" className="mt-6"><Link href="/collections">See your collections</Link></Button>
  </div>
);

function CollectionsList() {
  const { data, isPending, isError, refetch } = useCollections();
  const create = useCreateCollection();
  const [title, setTitle] = useState("");
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const make = (input: Parameters<typeof create.mutate>[0]) =>
    create.mutate(input, {
      onSuccess: ({ id }) => navigate(`/collections/${id}`),
      onError: () => toast({ title: "The collection could not be made. Try again.", variant: "destructive" }),
    });
  const collections = data?.collections ?? [];

  return (
    <div className={PAGE}>
      <h1 className="text-4xl">Collections</h1>
      <p className="mt-3 max-w-[60ch] text-lg text-muted-foreground">Gather records around a subject of your own, say why each belongs, and send the lot to someone with a link.</p>
      <form className="mt-6 flex gap-2" onSubmit={(event) => { event.preventDefault(); if (title.trim()) make({ title: title.trim() }); }}>
        <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Bronze Age trade" aria-label="Name of the new collection" className="h-12 md:text-base" />
        <Button type="submit" size="lg" className="h-12" disabled={!title.trim() || create.isPending}>Start it</Button>
      </form>

      {isError ? (
        <div className="mt-10 space-y-3"><p>Your collections could not be loaded.</p><Button variant="outline" onClick={() => void refetch()}>Try again</Button></div>
      ) : isPending ? (
        <div className="mt-10 h-24 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading your collections" />
      ) : collections.length > 0 ? (
        <ul className="mt-10 border-t">
          {collections.map(({ id, title, description, items, visibility }) => (
            <li key={id} className="border-b">
              <Link href={`/collections/${id}`} className="group block py-5">
                <h2 className="text-2xl group-hover:underline">{title}</h2>
                {description && <p className="mt-1">{description}</p>}
                <p className="mt-1 text-muted-foreground">
                  {held(items.length)}{items.length > 0 && `: ${items.slice(0, 4).map(({ ref }) => ref.name ?? ref.id).join(", ")}${items.length > 4 ? " and more" : ""}`}
                  {visibility === "public" && ". Open to anyone with the link"}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <section className="mt-12">
          <h2 className="text-2xl">Or begin with this one</h2>
          <button type="button" disabled={create.isPending} onClick={() => make(STARTER)} className="mt-4 flex w-full items-center gap-4 rounded-lg border bg-card p-5 text-left hover:border-primary">
            <span className="flex-1">
              <span className="block font-serif text-xl">{STARTER.title}</span>
              <span className="mt-1 block">{STARTER.description}</span>
              <span className="mt-1 block text-muted-foreground">{STARTER.items.map(({ name }) => name).join(", ")}</span>
            </span>
            <ArrowRight className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          </button>
          <p className="mt-6 text-muted-foreground">You can also press Collect on the page of any record. Collections are tied to this browser.</p>
        </section>
      )}
    </div>
  );
}

/** Text that is changed where it stands, and kept once the field is left. */
function Editable({ value, label, placeholder, onSave, className }: { value: string; label: string; placeholder?: string; onSave: (value: string) => void; className: string }) {
  const [text, setText] = useState(value);
  return (
    <div className={`group relative ${className}`}>
    <textarea
      rows={1}
      value={text}
      onChange={(event) => setText(event.target.value.replace(/\n/g, " "))}
      onBlur={() => (text.trim() || placeholder ? text.trim() !== value && onSave(text.trim()) : setText(value))}
      onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }}
      aria-label={label}
      placeholder={placeholder}
      className={`-mx-2 block w-[calc(100%+0.5rem)] resize-none rounded border border-transparent bg-transparent px-2 [field-sizing:content] placeholder:text-muted-foreground hover:border-input focus-visible:border-input focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring pr-9`}
    />
      <Pencil className="pointer-events-none absolute right-0 top-[0.6em] h-4 w-4 text-muted-foreground group-focus-within:hidden" aria-hidden="true" />
    </div>
  );
}

function Owned({ collection }: { collection: Collection }) {
  const { id, title, description = "", items, visibility, shareToken } = collection;
  const update = useUpdateCollection();
  const remove = useDeleteCollection();
  const add = useAddToCollection();
  const takeOut = useRemoveFromCollection();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(items.length === 0);
  const open = visibility === "public";
  const onError = () => toast({ title: "That could not be saved. Try again.", variant: "destructive" });
  const copy = async () => {
    const url = collectionShareUrl(shareToken, window.location.origin);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "The link could not be copied", description: url });
    }
  };

  return (
    <div className={PAGE}>
      <Link href="/collections" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Collections</Link>
      {!editing && (
        <>
          <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
            <h1 className="text-4xl">{title}</h1>
            <Button variant="outline" onClick={() => setEditing(true)}><Pencil />Change it</Button>
          </div>
          {description && <p className="mt-2 max-w-[65ch] text-lg">{description}</p>}
          <p className="mt-1 text-muted-foreground">{held(items.length)}{open && ", shared by link"}</p>
        </>
      )}
      {editing && <>
      <h1 className="sr-only">{title}</h1>
      <Editable value={title} label="Name of the collection" onSave={(title) => update.mutate({ id, title }, { onError })} className="mt-3 font-serif text-4xl" />
      <Editable value={description} label="What it is about" placeholder="Say what it is about" onSave={(description) => update.mutate({ id, description }, { onError })} className="mt-1 text-lg" />

      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 border-y py-3">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-3">
          <Switch aria-label="Share by link" checked={open} onCheckedChange={(on) => update.mutate({ id, visibility: on ? "public" : "private" }, { onError })} />
          <span><span className="block font-medium">Share by link</span><span className="block text-sm text-muted-foreground">{open ? "Anyone with the link can read it" : "Off: only you can see it"}</span></span>
        </label>
        {open && <Button variant="outline" onClick={() => void copy()}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy the link"}</Button>}
        <AlertDialog>
          <AlertDialogTrigger asChild><Button variant="ghost" className="ml-auto text-muted-foreground"><Trash2 />Delete</Button></AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete “{title}”?</AlertDialogTitle>
              <AlertDialogDescription>The list and your notes go for good. The records in it stay in the atlas.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction onClick={() => remove.mutate(id, { onSuccess: () => navigate("/collections"), onError })}>Delete it</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      <div className="mt-6"><AddRecords collection={collection} onAdd={(ref) => add.mutate({ id, ref }, { onError })} /></div>
      {items.length > 0 && <Button className="mt-4" onClick={() => setEditing(false)}><Check />Done</Button>}
      </>}
      <div className="mt-8">
        {items.length > 0 ? (
          <CollectionItems items={items} onRemove={editing ? ({ stableId }) => takeOut.mutate({ id, stableId }, { onError }) : undefined} onNote={editing ? ({ ref }, note) => add.mutate({ id, ref, note }, { onError }) : undefined} />
        ) : (
          <p className="text-muted-foreground">Nothing in it yet. Search above, or press Collect on the page of any record.</p>
        )}
      </div>
    </div>
  );
}

function CollectionDetail({ id }: { id: string }) {
  const { data, isPending, error, refetch } = useCollection(id);
  if (isPending) return <Loading />;
  if (error && !error.message.startsWith("404")) return <LoadFailed page what="This collection" retry={refetch} />;
  if (!data?.collection) return <Missing>It may have been deleted, or made in another browser.</Missing>;
  return <Owned key={id} collection={data.collection} />;
}

/** What someone else sees by the link: to read, not to change. */
export function SharedCollectionPage() {
  const [, params] = useRoute("/shared/collection/:token");
  const { data, isPending, error, refetch } = useSharedCollection(params?.token);
  if (isPending) return <Loading />;
  if (error && !error.message.startsWith("404")) return <LoadFailed page what="This collection" retry={refetch} />;
  if (!data?.collection) return <Missing>Its owner may have closed or deleted it.</Missing>;
  const { title, description, items } = data.collection;
  return (
    <div className={PAGE}>
      <p className="text-highlight">A collection shared with you</p>
      <h1 className="mt-1 text-4xl">{title}</h1>
      {description && <p className="mt-2 text-lg">{description}</p>}
      <p className="mt-1 text-muted-foreground">{held(items.length)}</p>
      <div className="mt-8"><CollectionItems items={items} /></div>
    </div>
  );
}

export default function CollectionsPage() {
  const [, params] = useRoute("/collections/:id");
  return params?.id ? <CollectionDetail id={params.id} /> : <CollectionsList />;
}
