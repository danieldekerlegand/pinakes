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
      <Tabs defaultValue="send" className="mt-8 max-w-2xl">
        <TabsList className="h-auto w-full justify-start gap-6 overflow-x-auto rounded-none border-b bg-transparent p-0">
          {[["send", "Add or correct"], ["check", stats?.pending ? `Review what others sent (${stats.pending})` : "Review what others sent"], ["look-after", "Look after a subject"]].map(([value, label]) => (
            <TabsTrigger key={value} value={value} className="rounded-none border-b-2 border-transparent px-0 pb-2.5 pt-2 text-base data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">{label}</TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="send" className="mt-8"><ContributeForm about={about} /></TabsContent>
        <TabsContent value="check" className="mt-8"><ReviewList /></TabsContent>
        <TabsContent value="look-after" className="mt-8"><Stewards /></TabsContent>
      </Tabs>
    </div>
  );
}
