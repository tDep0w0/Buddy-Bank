import { describe, expect, it } from "vitest";
import { keyboardProps } from "./keyboard";

describe("keyboard configuration", () => {
  it("uses the decimal pad for money and the number pad for counts", () => {
    expect(keyboardProps("decimal")).toMatchObject({
      keyboardType: "decimal-pad",
      returnKeyType: "done",
      autoCorrect: false,
      autoCapitalize: "none",
      label: "Amount",
    });
    expect(keyboardProps("number")).toMatchObject({
      keyboardType: "number-pad",
      maxLength: 9,
      label: "Number",
    });
    expect(keyboardProps("decimal").maxLength).toBeGreaterThan(0);
  });

  it("uses search return keys and safe text defaults", () => {
    expect(keyboardProps("search")).toMatchObject({ returnKeyType: "search", label: "Search" });
    expect(keyboardProps("default")).toMatchObject({
      keyboardType: "default",
      autoCapitalize: "sentences",
      autoCorrect: true,
      maxLength: 120,
    });
    expect(keyboardProps("email").keyboardType).toBe("email-address");
    expect(keyboardProps("password")).toMatchObject({ secureTextEntry: true, label: "Password" });
  });

  it("falls back safely and stays serializable for RN props", () => {
    expect(keyboardProps("unseen-kind")).toEqual(keyboardProps("default"));
    for (const kind of ["decimal", "search", "default", "password"] as const) {
      expect(JSON.parse(JSON.stringify(keyboardProps(kind)))).toEqual(keyboardProps(kind));
    }
  });
});
