import { supabase } from "./supabase";
import { File } from "expo-file-system";
import * as Crypto from "expo-crypto";
import { API_URL, getAuthHeaders } from "./api";

export type ReceiptItem = { item: string; price: number };

/**
 * Upload to the private receipts bucket and return a short-lived signed URL.
 * This requires authenticated upload/read policies on that bucket.
 */
export async function uploadReceiptImage(localUri: string): Promise<string> {
  // Use expo-file-system's File class which supports .arrayBuffer() natively in RN
  const file = new File(localUri);
  const arrayBuffer = await file.arrayBuffer();

  const fileName = `${Crypto.randomUUID()}.jpg`;

  const { data, error } = await supabase.storage
    .from("receipts")
    .upload(fileName, arrayBuffer, {
      contentType: "image/jpeg",
      upsert: false,
    });

  if (error) throw error;

  const { data: signed, error: signedError } = await supabase.storage
    .from("receipts")
    .createSignedUrl(data.path, 60 * 60);
  if (signedError) throw signedError;
  return signed.signedUrl;
}

/**
 * Call the backend AI service to analyze a receipt image.
 * Returns an array of { item, price }.
 */
export async function analyzeReceipt(imageUrl: string): Promise<ReceiptItem[]> {
  const response = await fetch(
    `${API_URL}/receipts/?image_url=${encodeURIComponent(imageUrl)}`,
    { method: "POST", headers: await getAuthHeaders() },
  );

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(
      (err as Record<string, string>).detail || "Failed to analyze receipt",
    );
  }

  return await response.json();
}

/**
 * Upload a receipt image and analyze it in one step.
 */
export async function scanReceipt(
  localUri: string,
): Promise<{ imageUrl: string; items: ReceiptItem[] }> {
  const imageUrl = await uploadReceiptImage(localUri);
  const items = await analyzeReceipt(imageUrl);
  return { imageUrl, items };
}
