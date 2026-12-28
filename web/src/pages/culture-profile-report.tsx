import { useEffect, useMemo } from "react";
import { Link, useRoute } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { LoadFailed } from "@/components/shared/LoadFailed";
import type { CultureProfile } from "@contracts/types";
import {
  buildCultureProfileReportHtml,
  REPORT_CSS,
  type ReportSocioCulturalSummary,
} from "@/lib/culture-profile-report";
import { placesSvg } from "@/lib/places-svg";
import { unmatchedName } from "@/components/language-names";

interface EntityMedia {
  assets?: Array<{
    id: string;
    title: string;
    sourceUrl: string;
    license?: string;
    attribution?: string;
    primary?: boolean;
  }>;
}

type Named = { id: string; name?: string };
type Settled = Named & { latitude: number | null; longitude: number | null };

/** The records a profile names by id alone, from the list each is served in. */
async function namedRecords(path: string, key: string): Promise<Map<string, string>> {
  const res = await fetch(`/api/${path}`);
  if (!res.ok) throw new Error(`Could not load ${path}`);
  const rows: Named[] = (await res.json())[key] ?? [];
  return new Map(rows.map((row) => [row.id, row.name ?? row.id]));
}

export default function CultureProfileReportPage() {
  const [, params] = useRoute("/culture-profile/:id/report");
  const cultureId = params?.id;

  const { data: profile, isLoading, isError, refetch } = useQuery<CultureProfile | null>({
    queryKey: ["/api/culture-profiles", cultureId],
    enabled: !!cultureId,
    queryFn: async () => {
      const res = await fetch(`/api/culture-profiles/${cultureId}`);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error("Failed to load culture profile");
      return res.json();
    },
  });

  const { data: mediaResponse } = useQuery<EntityMedia>({
    queryKey: ["/api/media-assets/entity/culture_profile", cultureId],
    enabled: !!cultureId,
    queryFn: async () => {
      const res = await fetch(
        `/api/media-assets/entity/culture_profile/${cultureId}`,
      );
      if (res.status === 404) return { assets: [] };
      if (!res.ok) throw new Error("Could not load its pictures");
      return res.json();
    },
  });

  const { data: names, isLoading: namesLoading, isError: namesFailed, refetch: askNames } = useQuery<{ summary: ReportSocioCulturalSummary; places: string[]; map: string }>({
    queryKey: ["/api/culture-profiles", cultureId, "socio-cultural"],
    enabled: !!profile,
    queryFn: async () => {
      const [res, art, music, architecture, literature, cuisines, settlements] = await Promise.all([
        fetch(`/api/culture-profiles/${cultureId}/socio-cultural`),
        namedRecords("art-traditions", "traditions"),
        namedRecords("music-traditions", "traditions"),
        namedRecords("architectural-styles", "styles"),
        namedRecords("literary-traditions", "traditions"),
        namedRecords("cuisines", "cuisines"),
        fetch("/api/settlements").then(async (served) => {
          if (!served.ok) throw new Error("Could not load settlements");
          return new Map(((await served.json()).settlements as Settled[]).map((row) => [row.id, row]));
        }),
      ]);
      if (!res.ok) throw new Error("Could not load what the profile lists");
      const served: ReportSocioCulturalSummary = await res.json();
      // What the service has no record of is still part of the profile.
      const listed = (rows: Named[] | undefined, ids: string[] | undefined, spell?: (id: string) => string) =>
        (ids ?? []).map((id) => ({ id, name: rows?.find((row) => row.id === id)?.name ?? spell?.(id) }));
      const named = (names: Map<string, string>, ids?: string[]) =>
        (ids ?? []).map((id) => ({ id, name: names.get(id) }));
      const cuisine = profile!.associatedCuisineId;
      return {
        summary: {
          languages: listed(served.languages, profile!.associatedLanguageIds, unmatchedName),
          religions: listed(served.religions, profile!.associatedReligionIds),
          writingSystems: listed(served.writingSystems, profile!.associatedWritingSystemIds),
          artTraditions: named(art, profile!.associatedArtTraditionIds),
          musicTraditions: named(music, profile!.associatedMusicTraditionIds),
          architecturalStyles: named(architecture, profile!.associatedArchitecturalStyleIds),
          literaryTraditions: named(literature, profile!.associatedLiteraryTraditionIds),
          cuisine: cuisine ? { id: cuisine, name: cuisines.get(cuisine) } : null,
        },
        places: (profile!.notableSettlements ?? []).map((id) => settlements.get(id)?.name ?? id),
        map: placesSvg((profile!.notableSettlements ?? []).flatMap((id) => {
          const { name, latitude, longitude } = settlements.get(id) ?? {};
          return name && latitude != null && longitude != null ? [{ name, lat: latitude, lng: longitude }] : [];
        })),
      };
    },
  });

  const reportHtml = useMemo(() => {
    if (!profile) return "";
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    return buildCultureProfileReportHtml({
      profile: names ? { ...profile, notableSettlements: names.places } : profile,
      media: mediaResponse?.assets,
      socioCultural: names?.summary,
      placesMap: names?.map,
      shareUrl: `${origin}/culture-profile/${profile.id}/report`,
    });
  }, [profile, mediaResponse, names]);

  useEffect(() => {
    if (profile) {
      document.title = `${profile.name} | Pinakes`;
    }
  }, [profile]);

  if (!cultureId) {
    return (
      <div className="p-8 text-center text-muted-foreground">
        This address names no culture.
      </div>
    );
  }

  if (isLoading || namesLoading) {
    return (
      <div className="p-8 text-center text-muted-foreground" role="status" data-testid="report-loading">
        Loading
      </div>
    );
  }

  if (profile === null) {
    return (
      <div className="page">
        <h1 className="text-3xl">There is no such culture</h1>
        <Link href="/?panel=discover" className="mt-3 inline-block text-primary underline">See all cultures</Link>
      </div>
    );
  }

  if (isError || !profile) {
    return <LoadFailed page what="This culture" retry={refetch} className="mt-10" />;
  }

  return (
    <>
      <style>{REPORT_CSS}</style>
      {namesFailed && (
        <p role="alert" className="p-4 text-center text-destructive">
          Some of what this culture lists could not be loaded.{" "}
          <button type="button" className="underline" onClick={() => void askNames()}>Try again</button>
        </p>
      )}
      <div
        data-testid="culture-profile-report"
        dangerouslySetInnerHTML={{
          __html: extractReportBody(reportHtml),
        }}
      />
    </>
  );
}

function extractReportBody(html: string): string {
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  return bodyMatch ? bodyMatch[1] : html;
}
