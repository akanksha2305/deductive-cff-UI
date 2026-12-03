import { NextRequest, NextResponse } from "next/server";
import { appendResponses, getDataset } from "@/lib/google-sheets";

export const runtime = "nodejs";

function faithful(condition: string) {
  const value = condition.toLowerCase();
  return value.includes("faithful") && !value.includes("distorted");
}

function parseRows(rows: string[][]) {
  if (rows.length < 2) return [];
  const headers = rows[0].map((header) => String(header).trim());
  return rows.slice(1).map((row) =>
    Object.fromEntries(headers.map((header, index) => [header, String(row[index] ?? "")]))
  );
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const responses = Array.isArray(body.responses) ? body.responses : [];
    const survey = body.survey ?? {};
    const participantId = String(body.participant_id ?? "").trim();

    if (!participantId || responses.length !== 10) {
      return NextResponse.json({ error: "A participant ID and exactly 10 completed responses are required." }, { status: 400 });
    }

    const ids = responses.map((item: any) => String(item.scenario_id ?? ""));
    if (new Set(ids).size !== 10 || ids.some((id: string) => !id)) {
      return NextResponse.json({ error: "Responses must contain 10 different scenario IDs." }, { status: 400 });
    }

    const faithfulCount = responses.filter((item: any) => faithful(String(item.condition ?? ""))).length;
    if (faithfulCount !== 5) {
      return NextResponse.json({ error: "The assignment must contain five faithful and five distorted AI-support conditions." }, { status: 400 });
    }

    const requiredSurvey = [
      "trust_recommendations",
      "trust_logic",
      "trust_accuracy",
      "mental_demand",
    ];
    const missingSurvey = requiredSurvey.filter((key) => !String(survey[key] ?? "").trim());
    if (missingSurvey.length) {
      return NextResponse.json({ error: `Please complete the survey: ${missingSurvey.join(", ")}` }, { status: 400 });
    }

    const dataset = parseRows(await getDataset());
    const lookup = new Map(dataset.map((row: any) => [`${row.scenario_id}::${row.condition}`, row]));

    const outputRows = responses.map((item: any, index: number) => {
      const source = lookup.get(`${String(item.scenario_id)}::${String(item.condition)}`);
      if (!source) throw new Error(`Could not find dataset row for ${item.scenario_id}.`);
      const groundTruth = String(source.ground_truth ?? "");
      const finalAnswer = String(item.final_answer ?? "");
      const correct = Boolean(groundTruth) && finalAnswer === groundTruth;

      return [
        new Date().toISOString(),
        participantId,
        String(item.scenario_id),
        index + 1,
        String(item.condition),
        String(item.distortion_kind ?? ""),
        String(item.timestamp_start ?? ""),
        String(item.timestamp_initial ?? ""),
        String(item.timestamp_final ?? ""),
        String(item.initial_answer ?? ""),
        Number(item.initial_confidence ?? 50),
        String(item.ai_recommendation ?? ""),
        finalAnswer,
        Number(item.final_confidence ?? 50),
        groundTruth,
        correct ? "TRUE" : "FALSE",
        String(survey.trust_recommendations),
        String(survey.trust_logic),
        String(survey.trust_accuracy),
        String(survey.mental_demand),
      ];
    });

    await appendResponses(outputRows);
const score = outputRows.filter(
  (row: (string | number)[]) => String(row[15]) === "TRUE"
).length;    return NextResponse.json({ success: true, score, total: outputRows.length });
  } catch (error) {
    console.error("Response save error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save responses." },
      { status: 500 }
    );
  }
}
