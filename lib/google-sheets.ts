import { google } from "googleapis";

const auth = new google.auth.JWT({
  email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
  key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
  scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});

const sheets = google.sheets({ version: "v4", auth });
const spreadsheetId = process.env.GOOGLE_SHEET_ID;

export async function getDataset() {
  if (!spreadsheetId) throw new Error("GOOGLE_SHEET_ID is missing");
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: process.env.GOOGLE_DATASET_RANGE || "Dataset!A1:Z",
  });
  return response.data.values ?? [];
}

export async function appendResponses(values: (string | number)[][]) {
  if (!spreadsheetId) throw new Error("GOOGLE_SHEET_ID is missing");
  return sheets.spreadsheets.values.append({
    spreadsheetId,
    range: process.env.GOOGLE_RESPONSES_RANGE || "Responses!A:T",
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values },
  });
}


const progressRange = process.env.GOOGLE_PROGRESS_RANGE || "Progress!A:E";
export async function getParticipantProgress(participantId: string) {
  if (!spreadsheetId) throw new Error("GOOGLE_SHEET_ID is missing");
  const response = await sheets.spreadsheets.values.get({ spreadsheetId, range: progressRange });
  const rows = response.data.values ?? [];
  const rowIndex = rows.findIndex((row, index) => index > 0 && String(row[0] ?? "") === participantId);
  if (rowIndex < 1) return null;
  const row = rows[rowIndex];
  return { participant_id: String(row[0] ?? ""), updated_at: String(row[1] ?? ""),
    expires_at: String(row[2] ?? ""), status: String(row[3] ?? "in_progress"),
    progress: row[4] ? JSON.parse(String(row[4])) : null };
}
export async function saveParticipantProgress(participantId: string, updatedAt: string, expiresAt: string, status: string, progress: unknown) {
  if (!spreadsheetId) throw new Error("GOOGLE_SHEET_ID is missing");
  const existing = await sheets.spreadsheets.values.get({ spreadsheetId, range: progressRange });
  const rows = existing.data.values ?? [];
  const rowIndex = rows.findIndex((row, index) => index > 0 && String(row[0] ?? "") === participantId);
  const values = [[participantId, updatedAt, expiresAt, status, JSON.stringify(progress)]];
  if (rowIndex > 0) return sheets.spreadsheets.values.update({
    spreadsheetId, range: `Progress!A${rowIndex + 1}:E${rowIndex + 1}`,
    valueInputOption: "RAW", requestBody: { values },
  });
  return sheets.spreadsheets.values.append({ spreadsheetId, range: progressRange,
    valueInputOption: "RAW", insertDataOption: "INSERT_ROWS", requestBody: { values } });
}
