import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Share2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Choice } from "@/components/quiz/Choice";
import { Options } from "@/components/quiz/Options";
import { PlacePicker, type Spot } from "@/components/quiz/PlacePicker";
import { SortOrder } from "@/components/quiz/SortOrder";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import {
  addResult, browserStorage, categoryMastery, clearHistory, loadAutoScale, loadHistory, newResultId, overallStats,
  saveAutoScale, scorePct, suggestDifficulty, type Difficulty, type QuizResult,
} from "@/lib/quiz-progress";
import { quizResultShareUrl, resultMessage, resultShareText, TOPICS } from "@/lib/quiz-share";

type Shared = { id: string; category: string; difficulty: Difficulty; question: string; hint?: string; explanation?: string };
type Question = Shared & (
  | { type: "multiple_choice"; options: string[]; answer: number }
  | { type: "drag_sort"; options: string[]; answer: string[] }
  | { type: "map_click"; answer: Spot }
);
type Session = { questions: Question[]; category: string; difficulty: Difficulty };
type Setup = { category: string; difficulty: Difficulty; count: number };
type Marked = { correct: boolean; distanceKm?: number };

const ASKED = ["mixed", "geography", "families", "languages", "grammar", "writing_systems"];
const LEVELS: { value: Difficulty; label: string }[] = [{ value: "easy", label: "Easy" }, { value: "medium", label: "Medium" }, { value: "hard", label: "Hard" }];
const LENGTHS = [5, 10, 15, 20].map((value) => ({ value, label: String(value) }));
const plural = (n: number, word: string) => `${n.toLocaleString("en")} ${word}${n === 1 ? "" : "s"}`;

export default function QuizPage() {
  const [setup, setSetup] = useState<Setup>({ category: "mixed", difficulty: "easy", count: 10 });
  const [round, setRound] = useState(0);
  const [history, setHistory] = useState<QuizResult[]>(() => loadHistory(browserStorage()));

  return (
    <div className="page [&>*]:mx-auto [&>*]:max-w-3xl">
      {round === 0 ? (
        <Start setup={setup} onChange={setSetup} onStart={() => setRound(Date.now())} history={history} onForget={() => {
          clearHistory(browserStorage());
          setHistory([]);
        }} />
      ) : (
        <Round key={round} id={round} setup={setup} onLeave={() => setRound(0)} onAgain={() => setRound(Date.now())}
          onDone={(result) => setHistory(addResult(browserStorage(), result))} />
      )}
    </div>
  );
}

function Start({ setup, onChange, onStart, history, onForget }: {
  setup: Setup; onChange: (setup: Setup) => void; onStart: () => void; history: QuizResult[]; onForget: () => void;
}) {
  const [adapt, setAdapt] = useState(() => loadAutoScale(browserStorage()));
  const { category, difficulty } = setup;
  const suggested = adapt ? suggestDifficulty([...history], difficulty, category === "mixed" ? undefined : category) : difficulty;
  const stats = overallStats(history, Date.now());
  return (
    <>
      <h1 className="text-4xl">Test yourself</h1>
      <p className="mt-3 max-w-[55ch] text-lg text-muted-foreground">Where is it spoken, which came first, what kind of script is that? The questions are drawn from the atlas, so no two rounds are the same. Choose what to be asked about, or just start.</p>
      <div className="mt-8 space-y-7">
        <Choice title="About" options={ASKED.map((value) => ({ value, label: TOPICS[value] }))} value={category} onChange={(value) => onChange({ ...setup, category: value })} />
        <div>
          <Choice title="How hard" options={LEVELS} value={suggested} onChange={(value) => onChange({ ...setup, difficulty: value })} disabled={adapt} />
          <label className="mt-3 inline-flex min-h-11 cursor-pointer items-center gap-3 text-muted-foreground">
            <Switch checked={adapt} onCheckedChange={(on) => { setAdapt(on); saveAutoScale(browserStorage(), on); }} />
            Set it by how I have been doing
          </label>
        </div>
        <Choice title="How many questions" options={LENGTHS} value={setup.count} onChange={(count) => onChange({ ...setup, count })} />
        <Button size="lg" className="w-full sm:w-auto sm:px-10" onClick={() => { onChange({ ...setup, difficulty: suggested }); onStart(); }}>Start the quiz</Button>
      </div>

      {history.length > 0 && (
        <section className="mt-14 border-t pt-8">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-2xl">How you have done</h2>
            <Button variant="ghost" size="sm" onClick={onForget}>Forget it all</Button>
          </div>
          <p className="mt-1 text-muted-foreground">
            {plural(stats.attempts, "round")}, {stats.accuracyPct}% of answers right{stats.dayStreak > 1 ? `, ${stats.dayStreak} days in a row` : ""}. Kept in this browser only.
          </p>
          <ul className="mt-5 space-y-4">
            {categoryMastery(history).map(({ category: topic, accuracyPct, totalCorrect, totalQuestions }) => (
              <li key={topic}>
                <div className="flex justify-between gap-4"><span>{TOPICS[topic] ?? topic}</span><span className="tabular-nums text-muted-foreground">{totalCorrect} of {totalQuestions}</span></div>
                <div className="mt-1.5 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${accuracyPct}%` }} /></div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Round({ id, setup, onLeave, onAgain, onDone }: { id: number; setup: Setup; onLeave: () => void; onAgain: () => void; onDone: (result: QuizResult) => void }) {
  const [marks, setMarks] = useState<Marked[]>([]);
  const [at, setAt] = useState(0);
  const [result, setResult] = useState<QuizResult | null>(null);
  const { data, error, refetch } = useQuery<Session>({
    queryKey: ["/api/quiz", id],
    queryFn: async () => (await apiRequest("GET", `/api/quiz?${new URLSearchParams({ ...setup, count: String(setup.count) })}`)).json(),
    // One to point at on the map comes first: it needs no terms
    select: (session) => ({ ...session, questions: [...session.questions].sort((a, b) => Number(b.type === "map_click") - Number(a.type === "map_click")).filter((question, i, all) => i === 0 || question !== all[0]) }),
    staleTime: Infinity,
    gcTime: 0,
  });
  const leave = <Button variant="ghost" size="sm" className="-ml-3" onClick={onLeave}><ArrowLeft />Leave the quiz</Button>;

  if (error || data?.questions.length === 0) {
    return (
      <div className="space-y-4">
        {leave}
        <h1 className="text-2xl">{error ? "The questions could not be loaded." : "The atlas has no questions of this kind yet."}</h1>
        {error && <Button variant="outline" onClick={() => void refetch()}>Try again</Button>}
      </div>
    );
  }
  if (!data) {
    return <div className="space-y-4" role="status" aria-label="Drawing the questions"><h1 className="sr-only">Test yourself</h1>{["h-6 w-40", "h-10", "h-14", "h-14", "h-14", "h-14"].map((size, i) => <div key={i} className={`${size} animate-pulse rounded-lg bg-muted`} />)}</div>;
  }
  const { questions } = data;
  if (result) return <Score result={result} questions={questions} marks={marks} onLeave={onLeave} onAgain={onAgain} />;

  const last = at === questions.length - 1;
  const next = () => {
    if (!last) return setAt(at + 1);
    const done: QuizResult = {
      id: newResultId(), category: data.category, difficulty: data.difficulty, timestamp: Date.now(),
      correct: marks.filter(({ correct }) => correct).length, total: marks.length,
    };
    setResult(done);
    onDone(done);
  };
  return (
    <>
      <div className="flex items-center justify-between">
        {leave}
        <p className="text-muted-foreground">Question {at + 1} of {questions.length}</p>
      </div>
      <div className="mt-3 flex gap-1" aria-hidden="true">
        {questions.map((question, i) => (
          <span key={question.id + i} className={`h-1.5 flex-1 rounded-full ${marks[i] ? (marks[i].correct ? "bg-success" : "bg-destructive") : i === at ? "bg-foreground/50" : "bg-muted"}`} />
        ))}
      </div>
      <Asked key={at} question={questions[at]} next={last ? "See how you did" : "Next question"} onMarked={(mark) => setMarks([...marks, mark])} onNext={next} />
    </>
  );
}

function Asked({ question, next, onMarked, onNext }: { question: Question; next: string; onMarked: (mark: Marked) => void; onNext: () => void }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const [order, setOrder] = useState(question.type === "drag_sort" ? question.options : []);
  const [guess, setGuess] = useState<Spot | null>(null);
  const [hinted, setHinted] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const check = useMutation({
    mutationFn: async (): Promise<Marked> => {
      if (question.type === "multiple_choice") return { correct: chosen === question.answer };
      if (question.type === "drag_sort") return { correct: order.every((item, i) => item === question.answer[i]) };
      return (await apiRequest("POST", "/api/quiz/score-map", { answer: question.answer, guess, difficulty: question.difficulty })).json();
    },
    onSuccess: onMarked,
  });
  const mark = check.data;
  const ready = question.type === "multiple_choice" ? chosen !== null : question.type === "map_click" ? guess !== null : true;

  return (
    <div className="mt-8">
      <h1 ref={heading} tabIndex={-1} className="text-3xl leading-tight outline-none">{question.question}</h1>
      <div className="mt-6">
        {question.type === "multiple_choice" && <Options question={question.question} options={question.options} chosen={chosen} onChoose={setChosen} right={mark ? question.answer : null} />}
        {question.type === "drag_sort" && <SortOrder items={order} onChange={setOrder} right={mark ? question.answer : null} />}
        {question.type === "map_click" && <PlacePicker guess={guess} onGuess={setGuess} right={mark ? question.answer : null} />}
      </div>

      <div aria-live="polite">
        {mark && (
          <div className="mt-6">
            <p className={`flex items-center gap-2 text-xl font-medium ${mark.correct ? "text-success" : "text-destructive"}`}>
              {mark.correct ? <Check className="h-5 w-5" aria-hidden="true" /> : <X className="h-5 w-5" aria-hidden="true" />}
              {mark.correct ? "Right" : question.type === "map_click" ? "Too far off" : "Not this time"}
              {mark.distanceKm !== undefined && <span className="text-base font-normal text-muted-foreground">{Math.round(mark.distanceKm).toLocaleString("en")} km away</span>}
            </p>
            {question.explanation && <p className="mt-1 text-muted-foreground">{question.explanation}</p>}
          </div>
        )}
        {check.isError && <p className="mt-6 text-destructive">The answer could not be checked. Try again.</p>}
        {hinted && !mark && <p className="mt-6 text-muted-foreground">{question.hint}</p>}
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        {mark
          ? <Button key="next" size="lg" autoFocus onClick={onNext}>{next}</Button>
          : <Button key="check" size="lg" disabled={!ready || check.isPending} onClick={() => check.mutate()}>Check my answer</Button>}
        {!mark && question.hint && !hinted && <Button size="lg" variant="ghost" onClick={() => setHinted(true)}>Give me a hint</Button>}
      </div>
    </div>
  );
}

/** The answer in words; a place on the map has its explanation instead. */
const answerOf = (question: Question) =>
  question.type === "multiple_choice" ? question.options[question.answer] : question.type === "drag_sort" ? question.answer.join(", ") : question.explanation;

function Score({ result, questions, marks, onLeave, onAgain }: { result: QuizResult; questions: Question[]; marks: Marked[]; onLeave: () => void; onAgain: () => void }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const [url, text] = [quizResultShareUrl(result, window.location.origin), resultShareText(result)];
    if (navigator.share) {
      // Closing the sheet rejects too, and wants nothing more done
      await navigator.share({ title: "Pinakes quiz", text, url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "The link could not be copied", description: url });
    }
  };
  return (
    <>
      <p className="text-muted-foreground">{TOPICS[result.category] ?? result.category}, {result.difficulty}</p>
      <h1 className="mt-1 text-6xl tabular-nums">{result.correct} / {result.total}</h1>
      <p className="mt-2 text-xl text-muted-foreground">{resultMessage(scorePct(result))}</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button size="lg" onClick={onAgain}>Another round</Button>
        <Button size="lg" variant="outline" onClick={() => void share()}>{copied ? <Check /> : <Share2 />}{copied ? "Link copied" : "Share the score"}</Button>
        <Button size="lg" variant="ghost" onClick={onLeave}>Change the questions</Button>
      </div>
      <h2 className="mt-12 text-2xl">The answers</h2>
      <ol className="mt-3 border-t">
        {questions.map((question, i) => (
          <li key={question.id + i} className="flex gap-3 border-b py-4">
            {marks[i].correct
              ? <Check className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-label="Right" />
              : <X className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-label="Wrong" />}
            <div>
              <p className="font-medium">{question.question}</p>
              <p className="mt-0.5 text-muted-foreground">{answerOf(question)}</p>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}
