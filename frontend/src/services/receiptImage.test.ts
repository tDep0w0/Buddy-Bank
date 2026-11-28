import { beforeEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({ manipulateAsync: vi.fn() }));

vi.mock("expo-image-manipulator", () => ({
  manipulateAsync: mocked.manipulateAsync,
  SaveFormat: { JPEG: "jpeg" },
}));
// Local stand-in: this test verifies the preparation contract, not native
// image manipulation or hosted Storage behavior.
vi.mock("./receipt", () => ({ MAX_RECEIPT_BYTES: 12 }));

import { isSupportedReceiptType, prepareReceiptImage } from "./receiptImage";

describe("receipt image preparation (IMPLEMENTED, native behavior not verified here)", () => {
  beforeEach(() => mocked.manipulateAsync.mockReset());

  it("rotates, caps width and re-encodes exactly once", async () => {
    mocked.manipulateAsync.mockResolvedValue({ uri: "file:///prepared.jpg", base64: "QUJD", width: 2048, height: 1000 });
    await expect(prepareReceiptImage("file:///original.heic", 90)).resolves.toEqual({
      uri: "file:///prepared.jpg", bytes: 3, rotated: 90, width: 2048, height: 1000,
    });
    expect(mocked.manipulateAsync).toHaveBeenCalledTimes(1);
    expect(mocked.manipulateAsync).toHaveBeenCalledWith(
      "file:///original.heic", [{ rotate: 90 }, { resize: { width: 2048 } }],
      { compress: 0.85, format: "jpeg", base64: true },
    );
  });

  it("rejects a prepared image above the size cap before upload", async () => {
    mocked.manipulateAsync.mockResolvedValue({ uri: "file:///large.jpg", base64: "A".repeat(20), width: 2048, height: 1000 });
    await expect(prepareReceiptImage("file:///large.jpg")).rejects.toThrow("maximum is 5 MiB");
  });

  it("accepts only supported receipt input types", () => {
    expect(isSupportedReceiptType("image/HEIC")).toBe(true);
    expect(isSupportedReceiptType("application/pdf")).toBe(false);
  });
});
