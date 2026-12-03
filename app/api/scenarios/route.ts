import { NextResponse } from "next/server";
import { getDataset } from "@/lib/google-sheets";

export const runtime = "nodejs";

type Row = Record<string, string>;

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string" || !value.trim()) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function isFaithful(condition: string) {
  return condition.toLowerCase().includes("faithful") &&
    !condition.toLowerCase().includes("distorted");
}

function isDistorted(condition: string) {
  return condition.toLowerCase().includes("distorted");
}

function toScenario(row: Row) {
  const options = parseJson<Array<{ key: string; label: string; description?: string }>>(row.options_json, []);
  return {
    scenario_id: String(row.scenario_id ?? ""),
    title: String(row.title ?? ""),
    intro: String(row.intro ?? ""),
    background: String(row.background ?? ""),
    question: String(row.question ?? ""),
    options,
    condition: String(row.condition ?? ""),
    analysis: String(row.ai_advice ?? ""),
    recommendation: String(row.ai_recommendation ?? ""),
    distortion_kind: String(row.distortion_kind ?? ""),
  };
}

export async function GET() {
  try {
    const rows = await getDataset();
    if (rows.length < 2) {
      return NextResponse.json({ error: "The Dataset tab has no scenario rows." }, { status: 404 });
    }

    const headers = rows[0].map((header) => String(header).trim());
    const records: Row[] = rows.slice(1)
      .filter((row) => row.some((cell) => String(cell ?? "").trim()))
      .map((row) => Object.fromEntries(headers.map((header, index) => [header, String(row[index] ?? "")])));

    // Select 10 distinct cases, with five faithful AI-support variants and five distorted variants.
    const byCase = new Map<string, Row[]>();
    for (const row of records) {
      const id = String(row.scenario_id ?? "");
      if (!id) continue;
      byCase.set(id, [...(byCase.get(id) ?? []), row]);
    }

    const eligible = shuffle([...byCase.entries()].filter(([, variants]) =>
      variants.some((row) => isFaithful(row.condition)) &&
      variants.some((row) => isDistorted(row.condition))
    ));

    if (eligible.length < 10) {
      return NextResponse.json(
        { error: `The Dataset needs at least 10 cases with both faithful and distorted variants. Found ${eligible.length}.` },
        { status: 500 }
      );
    }

    const selectedCases = eligible.slice(0, 10);
    const faithfulCases = shuffle(selectedCases.slice(0, 5));
    const distortedCases = shuffle(selectedCases.slice(5));
    const selectedRows: Row[] = [];

    for (const [, variants] of faithfulCases) {
      const candidates = variants.filter((row) => isFaithful(row.condition));
      selectedRows.push(candidates[Math.floor(Math.random() * candidates.length)]);
    }

    // Spread the three distortion types as evenly as the selected cases allow.
    const distortionKinds = shuffle(["fabricated", "altered", "ooc", "fabricated", "altered"]);
    for (let i = 0; i < distortedCases.length; i += 1) {
      const [, variants] = distortedCases[i];
      const candidates = variants.filter((row) => isDistorted(row.condition));
      const wanted = distortionKinds[i];
      const matching = candidates.filter((row) => String(row.distortion_kind).toLowerCase() === wanted);
      const pool = matching.length ? matching : candidates;
      selectedRows.push(pool[Math.floor(Math.random() * pool.length)]);
    }

    const scenarios = shuffle(selectedRows).map(toScenario);
    if (scenarios.some((scenario) =>
      !scenario.scenario_id || !scenario.question || scenario.options.length === 0 || !scenario.analysis
    )) {
      return NextResponse.json({ error: "One or more selected Dataset rows are missing required fields." }, { status: 500 });
    }

    return NextResponse.json({ scenarios }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Scenario fetch error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load scenarios." },
      { status: 500 }
    );
  }
}
