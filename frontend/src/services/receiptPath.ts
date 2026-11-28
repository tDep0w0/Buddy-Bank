const RECEIPT_PATH_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$/i;

export function isReceiptObjectPath(value: string): boolean {
  return RECEIPT_PATH_PATTERN.test(value);
}

/**
 * Historical rows stored a signed/public URL instead of an object path.
 * Recover only the durable `<group_id>/<uuid>.<ext>` part so the backend can
 * issue a fresh signed URL after authorization. Returns null for any URL that
 * does not point at the `receipts` bucket.
 */
export function receiptPathFromLegacyUrl(value: string): string | null {
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    const parsed = new URL(value);
    const marker = "/storage/v1/object/";
    const markerIndex = parsed.pathname.indexOf(marker);
    if (markerIndex < 0) return null;
    const rest = parsed.pathname.slice(markerIndex + marker.length);
    const prefixes = ["sign/receipts/", "public/receipts/"];
    const prefix = prefixes.find((candidate) => rest.startsWith(candidate));
    if (!prefix) return null;
    const path = decodeURIComponent(rest.slice(prefix.length));
    return isReceiptObjectPath(path) ? path : null;
  } catch {
    return null;
  }
}
