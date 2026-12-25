import { useQuery } from '@tanstack/react-query';

interface ContributionInfo {
  id: string;
  contributorName?: string;
  fieldName?: string;
  suggestedValue?: string;
  submittedAt: string;
  status: string;
}

interface ContributorAttributionProps {
  entityType: string;
  entityId: string;
}

export function ContributorAttribution({ entityType, entityId }: ContributorAttributionProps) {
  const { data } = useQuery<{ contributions: ContributionInfo[] }>({
    queryKey: ['/api/contributions/entity', entityType, entityId],
    queryFn: async () => {
      const res = await fetch(`/api/contributions/entity/${entityType}/${entityId}`);
      if (!res.ok) return { contributions: [] };
      return res.json();
    },
    staleTime: 30 * 1000,
  });

  const contributions = data?.contributions || [];
  if (contributions.length === 0) return null;

  return (
    <section className="border-t pt-4 text-sm">
      <h3 className="font-sans font-medium">Corrections from readers</h3>
      <ul className="mt-1 space-y-1 text-muted-foreground">
        {contributions.slice(0, 5).map((each) => (
          <li key={each.id}>
            {[each.fieldName ? each.fieldName.replace(/_/g, ' ') : 'The whole record', each.contributorName && `by ${each.contributorName}`, new Date(each.submittedAt).toLocaleDateString('en', { dateStyle: 'medium' })].filter(Boolean).join(', ')}
          </li>
        ))}
      </ul>
    </section>
  );
}
