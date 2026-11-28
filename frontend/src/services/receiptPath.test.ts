import { describe, expect, it } from "vitest";
import { isReceiptObjectPath, receiptPathFromLegacyUrl } from "./receiptPath";

const GROUP = "22222222-2222-4222-8222-222222222222";
const OBJECT = "99999999-9999-4999-8999-999999999999.jpg";
const PATH = `${GROUP}/${OBJECT}`;

describe("receiptPath", () => {
  it("accepts only durable object paths", () => {
    expect(isReceiptObjectPath(PATH)).toBe(true);
    expect(isReceiptObjectPath("../../etc/passwd")).toBe(false);
    expect(isReceiptObjectPath(`https://example.test/${PATH}`)).toBe(false);
  });

  it("recovers a path from historical signed and public receipt URLs", () => {
    const signed = `https://project.supabase.co/storage/v1/object/sign/receipts/${PATH}?token=abc`;
    const publicUrl = `https://project.supabase.co/storage/v1/object/public/receipts/${PATH}`;
    expect(receiptPathFromLegacyUrl(signed)).toBe(PATH);
    expect(receiptPathFromLegacyUrl(publicUrl)).toBe(PATH);
  });

  it("rejects arbitrary URLs without a receipts object path", () => {
    expect(receiptPathFromLegacyUrl("https://example.com/receipt.jpg")).toBeNull();
    expect(
      receiptPathFromLegacyUrl(
        `https://project.supabase.co/storage/v1/object/public/avatars/${PATH}`,
      ),
    ).toBeNull();
    expect(receiptPathFromLegacyUrl("not a url")).toBeNull();
  });
});
