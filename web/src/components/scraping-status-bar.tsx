import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Progress } from "@/components/ui/progress";
import { Loader2 } from "lucide-react";
import type { ScrapingJob } from "@contracts/types";

/** Every two seconds while a job runs, and otherwise often enough to notice one that starts. */
export const pollJobs = ({ state }: { state: { data?: ScrapingJob[] } }) =>
  state.data?.some((job) => job.status === "running" || job.status === "pending") ? 2_000 : 30_000;

export default function ScrapingStatusBar() {
  const { data: jobs = [] } = useQuery<ScrapingJob[]>({
    queryKey: ['/api/scraping-jobs'],
    refetchInterval: pollJobs,
  });

  const activeJob = jobs.find(job => job.status === 'running');
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (activeJob && (activeJob.totalWords || 0) > 0) {
      setProgress(((activeJob.completedWords || 0) / (activeJob.totalWords || 1)) * 100);
    }
  }, [activeJob]);

  if (!activeJob) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 bg-card border-t border-border p-4 shadow-material-2 z-30">
      <div className="max-w-7xl mx-auto flex items-center justify-between">
        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-2">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <span className="text-sm text-muted-foreground" data-testid="text-scraping-status">
              Scraping in progress...
            </span>
          </div>
          <div className="text-sm text-muted-foreground" data-testid="text-current-job">
            {activeJob.statusMessage || `Processing: ${activeJob.languageId} - ${activeJob.completedWords} / ${activeJob.totalWords} words`}
          </div>
        </div>
        
        <div className="flex items-center space-x-4">
          <div className="w-32">
            <Progress value={progress} className="h-2" />
          </div>
          <span className="text-sm text-muted-foreground" data-testid="text-progress-percentage">
            {Math.round(progress)}%
          </span>
        </div>
      </div>
    </div>
  );
}
