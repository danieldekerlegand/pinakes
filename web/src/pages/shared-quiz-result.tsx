import { Link, useRoute } from "wouter";
import { Button } from "@/components/ui/button";
import { scorePct } from "@/lib/quiz-progress";
import { decodeQuizResult, resultMessage, TOPICS } from "@/lib/quiz-share";

/** A score someone shared. All of it is in the link, so nothing is looked up. */
export default function SharedQuizResultPage() {
  const [, params] = useRoute("/shared/quiz/:token");
  const result = decodeQuizResult(params?.token);
  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      {result ? (
        <>
          <p className="text-muted-foreground">Someone shared their score with you</p>
          <h1 className="mt-1 text-6xl tabular-nums">{result.correct} / {result.total}</h1>
          <p className="mt-2 text-xl text-muted-foreground">{resultMessage(scorePct(result))}</p>
          <p className="mt-6"><span className="font-medium">{TOPICS[result.category] ?? result.category}</span>, {result.difficulty}</p>
        </>
      ) : (
        <>
          <h1 className="text-4xl">This score cannot be read</h1>
          <p className="mt-2 text-lg text-muted-foreground">The link may have been cut short when it was copied.</p>
        </>
      )}
      <Button asChild size="lg" className="mt-6"><Link href="/quiz">{result ? "Can you do better?" : "Take the quiz"}</Link></Button>
    </div>
  );
}
