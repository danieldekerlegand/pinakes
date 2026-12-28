import { LoadFailed } from "@/components/shared/LoadFailed";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/queryClient";

type Adoption = { steward: string; domain: string };

/** Who looks after which subject. Their word settles a contribution in it. */
export function Stewards() {
  const queryClient = useQueryClient();
  const [steward, setSteward] = useState("");
  const [domain, setDomain] = useState("");
  const { data, isPending, isError, refetch } = useQuery<{ adoptions: Adoption[] }>({ queryKey: ["/api/stewardship"] });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["/api/stewardship"] });
  const adopt = useMutation({ mutationFn: () => apiRequest("POST", "/api/stewardship/adopt", { steward: steward.trim(), domain: domain.trim() }), onSuccess: () => { setDomain(""); void refresh(); } });
  const release = useMutation({ mutationFn: (each: Adoption) => apiRequest("POST", "/api/stewardship/release", each), onSuccess: refresh });
  const failed = adopt.isError || release.isError;
  return (
    <div>
      <p className="max-w-[60ch] text-lg text-muted-foreground">If you know a culture, a region or a kind of record well, you can look after it. Where you agree with a contribution about it, that settles the matter.</p>
      <form className="mt-6 flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); adopt.mutate(); }}>
        <label className="flex-1 font-medium">Your name<Input required value={steward} onChange={(event) => setSteward(event.target.value)} className="mt-1.5 h-11 min-w-40 font-normal md:text-base" /></label>
        <label className="flex-1 font-medium">The subject<Input required value={domain} onChange={(event) => setDomain(event.target.value)} placeholder="Maya" className="mt-1.5 h-11 min-w-40 font-normal md:text-base" /></label>
        <Button type="submit" size="lg" disabled={adopt.isPending}>Look after it</Button>
      </form>
      {failed && <p role="alert" className="mt-3 text-destructive">That could not be saved. Try again.</p>}
      <h2 className="mt-10 text-2xl">Looked after now</h2>
      {isError ? <LoadFailed what="The list" retry={refetch} className="mt-3" /> : isPending ? <div className="mt-3 h-16 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading the list" /> : !data?.adoptions.length ? <p className="mt-2 text-muted-foreground">No subject has anyone yet.</p> : (
        <ul className="mt-3 border-t">
          {data.adoptions.map((each) => (
            <li key={`${each.steward} ${each.domain}`} className="flex items-center justify-between gap-4 border-b py-2.5">
              <span><span className="font-medium">{each.domain}</span>, by {each.steward}</span>
              <Button variant="ghost" size="sm" disabled={release.isPending} onClick={() => release.mutate(each)}>Give it up</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
