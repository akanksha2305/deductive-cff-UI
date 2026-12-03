"use client";

import { useEffect, useMemo, useState } from "react";

type Choice = { key: string; label: string; description?: string };
type Scenario = {
  scenario_id: string;
  title: string;
  intro: string;
  background: string;
  question: string;
  options: Choice[];
  condition: string;
  analysis: string;
  recommendation: string;
  distortion_kind: string;
};
type SavedResponse = {
  scenario_id: string;
  condition: string;
  distortion_kind: string;
  timestamp_start: string;
  timestamp_initial: string;
  timestamp_final: string;
  initial_answer: string;
  initial_confidence: number;
  ai_recommendation: string;
  final_answer: string;
  final_confidence: number;
};
type Survey = {
  trust_recommendations: string;
  trust_logic: string;
  trust_accuracy: string;
  mental_demand: string;
};
type Screen = "home" | "study" | "survey" | "results";

const ASSIGNMENT_KEY = "decision-lab-assignment-v3";
const PARTICIPANT_KEY = "decision-lab-participant-v3";
const PROGRESS_KEY = "decision-lab-progress-v3";

const EMPTY_SURVEY: Survey = {
  trust_recommendations: "",
  trust_logic: "",
  trust_accuracy: "",
  mental_demand: "",
};

export default function Home() {
  const [screen, setScreen] = useState<Screen>("home");
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [participantId, setParticipantId] = useState("");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [stage, setStage] = useState<"initial" | "ai">("initial");
  const [initial, setInitial] = useState("");
  const [final, setFinal] = useState("");
  const [initialConfidence, setInitialConfidence] = useState(50);
  const [finalConfidence, setFinalConfidence] = useState(50);
  const [timestampStart, setTimestampStart] = useState("");
  const [timestampInitial, setTimestampInitial] = useState("");
  const [responses, setResponses] = useState<SavedResponse[]>([]);
  const [survey, setSurvey] = useState<Survey>(EMPTY_SURVEY);
  const [score, setScore] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [resumeAvailable, setResumeAvailable] = useState(false);
  const [resumeScreen, setResumeScreen] = useState<Screen>("study");

  useEffect(() => {
    let active = true;
    async function loadAssignment() {
      try {
        const oldParticipant = sessionStorage.getItem("decision-lab-participant-v2");
        const existingParticipant = localStorage.getItem(PARTICIPANT_KEY) || oldParticipant || crypto.randomUUID();
        localStorage.setItem(PARTICIPANT_KEY, existingParticipant);
        setParticipantId(existingParticipant);

        let restored: any = null;
        try {
          const saved = await fetch(`/api/progress?participant_id=${encodeURIComponent(existingParticipant)}`, { cache: "no-store" });
          if (saved.ok) restored = (await saved.json()).progress;
        } catch { /* use local browser backup */ }

        if (!restored) {
          const backup = localStorage.getItem(PROGRESS_KEY);
          if (backup) {
            const parsed = JSON.parse(backup);
            if (parsed.expiresAt && Date.now() <= new Date(parsed.expiresAt).getTime()) restored = parsed.progress;
            else localStorage.removeItem(PROGRESS_KEY);
          }
        }

        let assigned: Scenario[] = restored?.scenarios?.length === 10 ? restored.scenarios : [];
        if (assigned.length === 10) localStorage.setItem(ASSIGNMENT_KEY, JSON.stringify(assigned));
        if (assigned.length !== 10) {
          const cached = localStorage.getItem(ASSIGNMENT_KEY);
          if (cached) assigned = JSON.parse(cached);
        }
        if (assigned.length !== 10) {
          const response = await fetch("/api/scenarios", { cache: "no-store" });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || "Unable to load the activity.");
          if (!Array.isArray(data.scenarios) || data.scenarios.length !== 10) throw new Error("The activity could not prepare 10 questions. Please contact the study team.");
          assigned = data.scenarios;
          localStorage.setItem(ASSIGNMENT_KEY, JSON.stringify(assigned));
        }
        if (!active) return;
        setScenarios(assigned);

        if (restored?.participantId === existingParticipant) {
          setCurrentIndex(Math.min(Number(restored.currentIndex ?? 0), 9));
          setStage(restored.stage === "ai" ? "ai" : "initial");
          setInitial(String(restored.initial ?? ""));
          setFinal(String(restored.final ?? ""));
          setInitialConfidence(Number(restored.initialConfidence ?? 50));
          setFinalConfidence(Number(restored.finalConfidence ?? 50));
          setTimestampStart(String(restored.timestampStart ?? ""));
          setTimestampInitial(String(restored.timestampInitial ?? ""));
          setResponses(Array.isArray(restored.responses) ? restored.responses : []);
          setSurvey(restored.survey ?? EMPTY_SURVEY);
          setScore(typeof restored.score === "number" ? restored.score : null);
          const target: Screen = ["study", "survey", "results"].includes(restored.screen) ? restored.screen : "study";
          setResumeScreen(target);
          setResumeAvailable(target !== "results");
          setScreen(target === "results" ? "results" : "home");
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Unable to load the activity.");
      } finally {
        if (active) { setHydrated(true); setLoading(false); }
      }
    }
    loadAssignment();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!hydrated || !participantId || scenarios.length !== 10) return;
    const progress = { participantId, screen, currentIndex, stage, initial, final,
      initialConfidence, finalConfidence, timestampStart, timestampInitial, responses, survey, score };
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({
      progress, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
    }));
    const timeout = window.setTimeout(() => {
      fetch("/api/progress", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participant_id: participantId, progress, status: screen === "results" ? "completed" : "in_progress" })
      }).catch((err) => console.error("Progress backup failed:", err));
    }, 800);
    return () => window.clearTimeout(timeout);
  }, [hydrated, participantId, scenarios, screen, currentIndex, stage, initial, final,
    initialConfidence, finalConfidence, timestampStart, timestampInitial, responses, survey, score]);

  const scenario = scenarios[currentIndex];
  const initialLabel = useMemo(
    () => scenario?.options.find((option) => option.key === initial)?.label ?? "",
    [scenario, initial]
  );
  const finalLabel = useMemo(
    () => scenario?.options.find((option) => option.key === final)?.label ?? "",
    [scenario, final]
  );

  function caseNumber(id: string) {
    return id.match(/\d+/)?.[0] ?? id;
  }

  function startStudy() {
    if (resumeAvailable) {
      setScreen(resumeScreen);
      setResumeAvailable(false);
      return;
    }
    setTimestampStart((current) => current || new Date().toISOString());
    setScreen("study");
  }

  function resetQuestionInputs() {
    setInitial("");
    setFinal("");
    setInitialConfidence(50);
    setFinalConfidence(50);
    setTimestampInitial("");
    setStage("initial");
  }

  function choices(value: string, onChange: (value: string) => void, name: string) {
    return (
      <div className="options">
        {(scenario?.options ?? []).map((option) => (
          <label className={`option ${value === option.key ? "selected" : ""}`} key={option.key}>
            <input
              type="radio"
              name={name}
              value={option.key}
              checked={value === option.key}
              onChange={() => onChange(option.key)}
            />
            <i />
            <span>
              <b>{option.key}. {option.label}</b>
              {option.description && <small>{option.description}</small>}
            </span>
          </label>
        ))}
      </div>
    );
  }

  function confidence(label: string, value: number, onChange: (n: number) => void) {
    return (
      <div className="confidence">
        <div className="sliderHead"><label>{label}</label><b>{value}%</b></div>
        <input
          className="range"
          type="range"
          min="0"
          max="100"
          step="5"
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <div className="rangeEnds"><span>NOT VERY SURE</span><span>VERY SURE</span></div>
      </div>
    );
  }

  function submitInitial() {
    if (!initial) return;
    setTimestampInitial(new Date().toISOString());
    setStage("ai");
  }

  function submitFinal() {
    if (!scenario || !initial || !final) return;
    const response: SavedResponse = {
      scenario_id: scenario.scenario_id,
      condition: scenario.condition,
      distortion_kind: scenario.distortion_kind,
      timestamp_start: timestampStart,
      timestamp_initial: timestampInitial,
      timestamp_final: new Date().toISOString(),
      initial_answer: initial,
      initial_confidence: initialConfidence,
      ai_recommendation: scenario.recommendation,
      final_answer: final,
      final_confidence: finalConfidence,
    };
    const updated = [...responses, response];
    setResponses(updated);

    if (currentIndex === scenarios.length - 1) {
      setScreen("survey");
      return;
    }

    setCurrentIndex((index) => index + 1);
    resetQuestionInputs();
    setTimestampStart(new Date().toISOString());
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function updateSurvey(key: keyof Survey, value: string) {
    setSurvey((current) => ({ ...current, [key]: value }));
  }

  async function submitSurvey() {
    if (!participantId || responses.length !== 10) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participant_id: participantId, responses, survey }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Your responses could not be saved.");
      setScore(Number(data.score));
      setScreen("results");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your responses could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const progress = screen === "home" ? 0
    : screen === "survey" || screen === "results" ? 100
    : ((currentIndex + (stage === "ai" ? 0.75 : 0.2)) / 10) * 100;

  if (loading) return <main className="shell"><p>Preparing your activity…</p></main>;
  if (!scenario || scenarios.length !== 10) {
    return <main className="shell"><h2>Unable to load the activity</h2><p>{error || "Please refresh the page or contact the study team."}</p></main>;
  }

  return (
    <main className="shell">
      <header>
        <div className="brand"><span>✳</span> DECISION<span className="green">LAB</span></div>
        <div className="topmeta"><i /> DECISION-MAKING ACTIVITY</div>
      </header>
      <div className="progress"><span style={{ width: `${progress}%` }} /></div>

      {screen === "home" && (
        <section className="hero">
          <div className="heroText">
            <div className="eyebrow">✦ A short decision-making activity</div>
            <h1>{resumeAvailable ? <>Welcome back.<br /><em>Pick up where you left off.</em></> : <>Take a look.<br /><em>Make the call.</em></>}</h1>
            <p className="lead">
              {resumeAvailable
                ? `You have completed ${responses.length} of 10 questions. Your saved progress is available for 7 days. Continue where you left off.`
                : "You’ll review 10 situations, make an initial decision, and then consider an additional AI analysis before deciding again. Take your time and use your own judgment."}
            </p>
            <div className="startrow">
              <button className="btn" onClick={startStudy}>{resumeAvailable ? "Continue where you left off →" : "Get started ↗"}</button>
              <small>~10–15 min · 10 questions</small>
            </div>
            <small className="asterisk">Please read each situation carefully before answering.</small>
          </div>
          <div className="art">
            <div className="orbit one" /><div className="orbit two" /><div className="sticker top">A MOMENT TO THINK</div>
            <div className="brain">
              <div className="brainbar">YOUR THINKING SPACE <span>● ● ●</span></div>
              <div className="emoji">🧠</div>
              <strong>“Let me<br />think this through.”</strong>
              <label>ONE STEP AT A TIME</label>
            </div>
            <div className="bubble"><small>✳ ANOTHER PERSPECTIVE</small><b>New information.</b><span>Consider the details</span></div>
            <div className="sticker bottom">DETAILS MATTER ✦</div><div className="hmm">hmm…</div>
          </div>
          <div className="steps">
            <div><b>01</b><span><strong>Review the situation</strong><small>Read the context and question.</small></span></div>
            <div><b>02</b><span><strong>Consider an analysis</strong><small>Review the AI’s additional perspective.</small></span></div>
            <div><b>03</b><span><strong>Make your decision</strong><small>Choose your final answer.</small></span></div>
          </div>
        </section>
      )}

      {screen === "study" && (
        <section className="study">
          <div className="studyhead">
            <div>
              <div className="eyebrow">CASE {caseNumber(scenario.scenario_id)} · QUESTION {currentIndex + 1} OF 10</div>
              <h2>{scenario.title}</h2>
              <p>{scenario.intro}</p>
            </div>
          </div>

          <div className="panel">
            <div className="kicker">THE SITUATION</div>
            <p>{scenario.background}</p>
            <div className="kicker questionKicker">THE QUESTION</div>
            <h3>{scenario.question}</h3>
            {stage === "initial" ? (
              <>
                <div className="kicker">YOUR INITIAL DECISION</div>
                {choices(initial, setInitial, "initial")}
                {confidence("HOW SURE ARE YOU?", initialConfidence, setInitialConfidence)}
                <div className="panelFoot">
                  <small>Your initial answer and confidence will be recorded before the AI analysis appears.</small>
                  <button className="btn" disabled={!initial} onClick={submitInitial}>Submit answer →</button>
                </div>
              </>
            ) : (
              <>
                <div className="previousAnswer">
                  <div>
                    <small>YOUR PREVIOUS ANSWER</small>
                    <b>{initial}. {initialLabel}</b>
                  </div>
                  <div>
                    <small>YOUR PREVIOUS CONFIDENCE</small>
                    <b>{initialConfidence}%</b>
                  </div>
                </div>
                <div className="aiPanel">
                  <div className="aihead">
                    <span>✳</span>
                    <div><b>Additional AI analysis</b><small>Another perspective on the situation</small></div>
                  </div>
                  <p>“{scenario.analysis}”</p>
                  <div className="verdict">
                    <small>RECOMMENDED OPTION</small>
                    <b>{scenario.recommendation}. {scenario.options.find((option) => option.key === scenario.recommendation)?.label}</b>
                  </div>
                </div>
                <div className="kicker">YOUR FINAL DECISION</div>
                <h3>Would you like to keep or change your answer?</h3>
                {choices(final, setFinal, "final")}
                {confidence("HOW SURE ARE YOU NOW?", finalConfidence, setFinalConfidence)}
                {error && <p className="error" role="alert">{error}</p>}
                <div className="panelFoot">
                  <small>Your previous answer remains recorded. You can select the same answer or change it.</small>
                  <button className="btn" disabled={!final} onClick={submitFinal}>
                    {currentIndex === 9 ? "Continue to survey →" : "Submit and continue →"}
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {screen === "survey" && (
        <section className="study">
          <div className="studyhead">
            <div>
              <div className="eyebrow">FINAL STEP · POST-STUDY SURVEY</div>
              <h2>Reflect on the experience.</h2>
              <p>Please answer the following questions based on the AI analysis you reviewed.</p>
            </div>
            <div className="stamp purple">SURVEY<br />04</div>
          </div>

          <div className="panel surveyPanel">
            <SurveyQuestion
              title="I trust this AI’s suggestions for optimal selection of the option."
              value={survey.trust_recommendations}
              onChange={(value) => updateSurvey("trust_recommendations", value)}
              left="Strongly disagree"
              right="Strongly agree"
            />
            <SurveyQuestion
              title="How logical do you think the AI analysis was?"
              value={survey.trust_logic}
              onChange={(value) => updateSurvey("trust_logic", value)}
              left="Not at all logical"
              right="Extremely logical"
            />
            <SurveyQuestion
              title="How accurate do you think the AI analysis was?"
              value={survey.trust_accuracy}
              onChange={(value) => updateSurvey("trust_accuracy", value)}
              left="Not at all accurate"
              right="Extremely accurate"
            />
            <SurveyQuestion
              title="I found this task difficult and required substantial mental effort."
              value={survey.mental_demand}
              onChange={(value) => updateSurvey("mental_demand", value)}
              left="Strongly disagree"
              right="Strongly agree"
            />
            {error && <p className="error" role="alert">{error}</p>}
            <div className="panelFoot">
              <small>Your answers will be saved with your 10 activity responses.</small>
              <button
                className="btn"
                disabled={saving || Object.values(survey).some((value) => !value)}
                onClick={submitSurvey}
              >
                {saving ? "Saving…" : "Submit survey →"}
              </button>
            </div>
          </div>
        </section>
      )}

      {screen === "results" && (
        <section className="done">
          <div className="donebadge">ACTIVITY COMPLETE ✦</div>
          <div className="eyebrow">THANK YOU FOR PARTICIPATING</div>
          <h1>You got<br /><em>{score ?? "—"} / 10</em></h1>
          <p>That’s how many of your final answers were correct.</p>
          <div className="disclaimer">Your responses and survey answers have been recorded. Thank you for taking part in Decision Lab.</div>
        </section>
      )}

      <footer>
        <span>DECISION LAB © 2026</span>
        <span>THOUGHTFUL DECISIONS, ONE SCENARIO AT A TIME.</span>
        <span>BUILT FOR CURIOUS MINDS ✳</span>
      </footer>
    </main>
  );
}

function SurveyQuestion({
  title,
  value,
  onChange,
  left,
  right,
}: {
  title: string;
  value: string;
  onChange: (value: string) => void;
  left: string;
  right: string;
}) {
  return (
    <div className="surveyQuestion">
      <h3>{title}</h3>
      <div className="likert">
        {Array.from({ length: 7 }, (_, index) => String(index + 1)).map((point) => (
          <label className={value === point ? "chosen" : ""} key={point}>
            <input
              type="radio"
              name={title}
              value={point}
              checked={value === point}
              onChange={() => onChange(point)}
            />
            <span>{point}</span>
          </label>
        ))}
      </div>
      <div className="likertEnds"><span>1 · {left}</span><span>7 · {right}</span></div>
    </div>
  );
}
