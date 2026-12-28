import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ContributeForm } from "@/components/contribute/ContributeForm";
import { ReviewList } from "@/components/contribute/ReviewList";
import { Stewards } from "@/components/contribute/Stewards";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/** Send in what is missing or wrong, check what others sent, or look after a subject. `?record=deity:zeus` opens on that record. */
export default function ContributePage() {
  const [about] = useState(() => {
    const [type, ...id] = (new URLSearchParams(window.location.search).get("record") ?? "").split(":");
    return type && id.length > 0 ? { type, id: id.join(":") } : null;
  });
  const { data: stats } = useQuery<{ pending: number }>({ queryKey: ["/api/contributions/stats"] });
  return (
    <div className="page">
      <h1 className="text-4xl">Help the atlas get it right</h1>
      <p className="mt-3 max-w-[60ch] text-lg text-muted-foreground">Tell us what is missing or wrong, and where you read it. Someone checks each one before it counts.</p>
      <div className="mt-8 grid gap-12 lg:grid-cols-[minmax(0,42rem)_1fr]">
      <Tabs defaultValue="send">
        <TabsList className="h-auto w-full justify-start gap-6 overflow-x-auto rounded-none border-b bg-transparent p-0">
          {[["send", "Add or correct"], ["check", stats?.pending ? `Review (${stats.pending})` : "Review"], ["look-after", "Look after"]].map(([value, label]) => (
            <TabsTrigger key={value} value={value} className="rounded-none border-b-2 border-transparent px-0 pb-2.5 pt-2 text-base data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">{label}</TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="send" className="mt-8"><ContributeForm about={about} /></TabsContent>
        <TabsContent value="check" className="mt-8"><ReviewList /></TabsContent>
        <TabsContent value="look-after" className="mt-8"><Stewards /></TabsContent>
      </Tabs>
      <aside className="max-w-md self-start rounded-lg border bg-card p-6 lg:mt-16" aria-labelledby="good">
        <h2 id="good" className="text-xl">What makes a good one</h2>
        <dl className="mt-4 space-y-4">
          <div><dt className="font-medium">One thing at a time</dt><dd className="text-muted-foreground">“The Kingdom of Kush ended about 350 CE, and the atlas has no end for it.”</dd></div>
          <div><dt className="font-medium">Where you read it</dt><dd className="text-muted-foreground">A book with its page, an article, or a museum’s own page. Not another atlas.</dd></div>
          <div><dt className="font-medium">How sure it is</dt><dd className="text-muted-foreground">If scholars disagree, say so. “Between 300 and 350 CE” is better than a guess.</dd></div>
        </dl>
      </aside>
      </div>
    </div>
  );
}
