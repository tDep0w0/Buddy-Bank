import type { DefaultAvatarKey } from "../../assets/images/Generic_Profile_Avatar";

export const defaultAvatarKeys = ["panda", "cat", "cat2", "bird", "bird2", "bug", "bull", "cow", "crocodile", "octopus", "pig", "whale"] as const satisfies readonly DefaultAvatarKey[];
const bundled: Record<DefaultAvatarKey, true> = Object.fromEntries(defaultAvatarKeys.map((key) => [key, true])) as Record<DefaultAvatarKey, true>;

type AvatarSource = { kind: "bundled"; key: DefaultAvatarKey } | { kind: "uri"; uri: string } | { kind: "fallback" };

export function resolveAvatarSource(value: unknown, allowLocal = false): AvatarSource {
  if (typeof value !== "string") return { kind: "fallback" };
  const uri = value.trim();
  const key = uri.startsWith("default:") ? uri.slice(8) : "";
  if (Object.prototype.hasOwnProperty.call(bundled, key)) return { kind: "bundled", key: key as DefaultAvatarKey };
  if (/\s|\\/.test(uri)) return { kind: "fallback" };
  if (/^https?:\/\/[^/?#]+/i.test(uri)) {
    try {
      const parsed = new URL(uri);
      if (parsed.hostname && !parsed.username && !parsed.password) return { kind: "uri", uri };
    } catch { /* Invalid network URL. */ }
  }
  if (allowLocal && /^(file:\/\/\/[^/]|(?:content|ph|assets-library):\/\/[^/])/i.test(uri)) return { kind: "uri", uri };
  return { kind: "fallback" };
}

export function avatarInitials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => Array.from(part)[0].toUpperCase()).join("") || "?";
}
