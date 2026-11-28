import { manipulateAsync, SaveFormat, type Action } from "expo-image-manipulator";
import { MAX_RECEIPT_BYTES } from "./receipt";

export type PreparedReceipt = { uri: string; bytes: number; rotated: number; width: number; height: number };

const SUPPORTED_INPUT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

export function isSupportedReceiptType(mime: string) {
  return SUPPORTED_INPUT_TYPES.includes(mime.toLowerCase());
}

/**
 * Keep receipt text legible: rotate as needed, cap width, and re-encode once.
 * The upload helper accepts the resulting JPEG and never stores the temp URI.
 */
export async function prepareReceiptImage(uri: string, rotateDegrees = 0): Promise<PreparedReceipt> {
  const actions: Action[] = [];
  if (rotateDegrees) actions.push({ rotate: rotateDegrees });
  actions.push({ resize: { width: 2048 } });
  const info = await manipulateAsync(uri, actions, {
    compress: 0.85,
    format: SaveFormat.JPEG,
    base64: true,
  });
  const bytes = info.base64 ? Math.ceil(info.base64.length * 3 / 4) : 0;
  if (bytes > MAX_RECEIPT_BYTES) {
    throw new Error(`Receipt image is ${(bytes / 1048576).toFixed(1)} MiB. Choose a smaller image; the maximum is 5 MiB.`);
  }
  return { uri: info.uri, bytes, rotated: rotateDegrees, width: info.width, height: info.height };
}
