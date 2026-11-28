import { supabase } from "./supabase";
import { File } from "expo-file-system";
import * as Crypto from "expo-crypto";
import { API_URL, getAuthHeaders } from "./api";
import { calendarDate } from "./expenseDate";
import { parseStructuredReceipt, type ReceiptExtraction } from "./receiptV1";

export type ReceiptItem = { item: string; price: number };
export type ReceiptAnalysis = { items: ReceiptItem[]; suggestedDate: string | null };

export function parseReceiptAnalysis(body: unknown): ReceiptAnalysis {
  if (Array.isArray(body)) return { items: body as ReceiptItem[], suggestedDate: null };
  const result = body as { items?: unknown; suggested_occurred_on?: unknown } | null;
  if (!Array.isArray(result?.items)) throw new Error("The receipt scan did not return any items.");
  const date = result.suggested_occurred_on;
  return { items: result.items as ReceiptItem[], suggestedDate: typeof date === "string" && calendarDate(date) ? date : null };
}

export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const MIME_TO_EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertGroupId(groupId: string): void {
  if (!UUID_PATTERN.test(groupId)) throw new Error("Invalid group for receipt.");
}

async function readError(response: Response, fallback: string): Promise<Error> {
  const body = await response.json().catch(() => ({}));
  const detail = (body as Record<string, unknown>).detail;
  if (typeof detail === "string" && detail) return new Error(detail);
  return new Error(fallback);
}

/**
 * Upload to the private receipts bucket and return the durable object path.
 * Signed URLs are never persisted; the backend issues fresh ones after auth.
 */
export async function uploadReceiptImage(
  localUri: string,
  groupId: string,
  actorId?: string,
): Promise<string> {
  assertGroupId(groupId);

  const file = new File(localUri);
  if (!file.size || file.size > MAX_RECEIPT_BYTES) {
    throw new Error("Receipt image must be between 1 byte and 5 MiB.");
  }
  const contentType = file.type.toLowerCase();
  const extension = MIME_TO_EXTENSION[contentType];
  if (!extension) throw new Error("Receipt image must be JPEG, PNG, or WebP.");

  const path = `${groupId}/${Crypto.randomUUID()}.${extension}`;
  const arrayBuffer = await file.arrayBuffer();
  const headers = await getAuthHeaders(false, actorId);
  if (!headers.Authorization) throw new Error("Your session changed. Sign in again.");
  const { data, error } = await supabase.storage
    .from("receipts")
    .upload(path, arrayBuffer, { contentType, upsert: false, headers });

  if (error) throw error;
  return data?.path ?? path;
}

/** Ask the backend to sign an authorized, already-uploaded receipt path. */
export async function getReceiptSignedUrl(
  path: string,
  groupId: string,
  forDraft = false,
): Promise<string> {
  const response = await fetch(
    `${API_URL}/receipts/signed-url?group_id=${encodeURIComponent(groupId)}` +
      `&path=${encodeURIComponent(path)}${forDraft ? "&draft=true" : ""}`,
    { headers: await getAuthHeaders() },
  );
  if (!response.ok) throw await readError(response, "Failed to open receipt");
  const body = (await response.json()) as { signedUrl?: string };
  if (!body.signedUrl) throw new Error("Receipt image is unavailable.");
  return body.signedUrl;
}

/** Send the private object path, never a client-supplied URL, to the AI API. */
export async function analyzeReceipt(
  path: string,
  groupId: string,
  actorId?: string,
  structured = false,
): Promise<ReceiptAnalysis> {
  const headers = await getAuthHeaders(false, actorId);
  if (!headers.Authorization) throw new Error("Your session changed. Sign in again.");
  const response = await fetch(
    `${API_URL}/receipts/?group_id=${encodeURIComponent(groupId)}` +
      `&path=${encodeURIComponent(path)}&include_date=true${structured ? "&version=1" : ""}`,
    { method: "POST", headers },
  );

  if (!response.ok) throw await readError(response, "Failed to analyze receipt");
  return parseReceiptAnalysis(await response.json());
}

/** Upload a receipt image and analyze it in one step. */
export async function scanReceipt(
  localUri: string,
  groupId: string,
  actorId?: string,
  structured = false,
): Promise<ReceiptAnalysis & { receiptPath: string }> {
  const receiptPath = await uploadReceiptImage(localUri, groupId, actorId);
  return { receiptPath, ...await analyzeReceipt(receiptPath, groupId, actorId, structured) };
}

/** Version 1 returns untrusted suggestions plus explicit warnings, never ledger values. */
export async function analyzeStructuredReceipt(
  path: string,
  groupId: string,
  actorId?: string,
): Promise<ReceiptExtraction> {
  const headers = await getAuthHeaders(false, actorId);
  if (!headers.Authorization) throw new Error("Your session changed. Sign in again.");
  const response = await fetch(
    `${API_URL}/receipts/?group_id=${encodeURIComponent(groupId)}` +
      `&path=${encodeURIComponent(path)}&version=1`,
    { method: "POST", headers },
  );
  if (!response.ok) throw await readError(response, "Failed to analyze receipt");
  return parseStructuredReceipt(await response.json());
}

export async function scanStructuredReceipt(
  localUri: string,
  groupId: string,
  actorId?: string,
): Promise<{ receiptPath: string; extraction: ReceiptExtraction }> {
  const receiptPath = await uploadReceiptImage(localUri, groupId, actorId);
  return { receiptPath, extraction: await analyzeStructuredReceipt(receiptPath, groupId, actorId) };
}
