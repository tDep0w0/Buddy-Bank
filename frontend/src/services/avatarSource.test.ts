import { describe, expect, it } from "vitest";
import { DEFAULT_AVATARS } from "../../assets/images/Generic_Profile_Avatar";
import { avatarInitials, defaultAvatarKeys, resolveAvatarSource } from "./avatarSource";

describe("avatar source", () => {
  it("maps default:pig to a bundled asset, never a URI", () => {
    expect(resolveAvatarSource("default:pig")).toEqual({ kind: "bundled", key: "pig" });
    expect(DEFAULT_AVATARS.pig).toBeTruthy();
  });

  it("covers every bundled asset", () => {
    expect([...defaultAvatarKeys].sort()).toEqual(Object.keys(DEFAULT_AVATARS).sort());
    for (const key of defaultAvatarKeys) expect(resolveAvatarSource(`default:${key}`)).toEqual({ kind: "bundled", key });
  });

  it.each(["default:unknown", "default:toString", "default:__proto__", null, undefined, "", " ", "//example.com/a", "https:///example.com", "https://", "https://user:pass@example.com/a", "data:image/png;base64,AA", "http://a.test/with space", "script:avatar", {}])("falls back for unsupported values (%s)", (value) => {
    expect(resolveAvatarSource(value)).toEqual({ kind: "fallback" });
  });

  it("preserves remote URLs exactly and limits local photo URIs to pickers", () => {
    const uri = "https://images.example.com/dir/avatar%20one.png?v=2";
    expect(resolveAvatarSource(uri)).toEqual({ kind: "uri", uri });
    for (const local of ["file:///var/photo.png", "content://media/photo", "ph://asset", "assets-library://asset/asset.JPG"]) {
      expect(resolveAvatarSource(local)).toEqual({ kind: "fallback" });
      expect(resolveAvatarSource(local, true)).toEqual({ kind: "uri", uri: local });
    }
  });

  it("uses deterministic initials when no image can be displayed", () => {
    expect(avatarInitials("  Test   B ")).toBe("TB");
    expect(avatarInitials(" ")).toBe("?");
  });
});
