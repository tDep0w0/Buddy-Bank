import type { ReactElement, ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { tokensFor } from "../../../theme/tokens";
import { Avatar } from "./Avatar";
import { DEFAULT_AVATARS } from "../../../../assets/images/Generic_Profile_Avatar";

const state = vi.hoisted(() => ({ failed: false }));
vi.mock("react", async (actual) => ({ ...await actual<typeof import("react")>(), useState: () => [state.failed, (value: boolean) => { state.failed = value; }] }));
vi.mock("react-native", () => ({ Image: "Image", View: "View", Text: "Text" }));
vi.mock("@expo/vector-icons", () => ({ Ionicons: "Ionicons" }));
vi.mock("@/theme/themeContext", () => ({ useTheme: () => ({ tokens: tokensFor("dark") }) }));

type Branch = ReactElement<{ children?: ReactNode; source?: { uri: string }; onError?: () => void }>;

it("renders the pig SVG instead of mounting a network image", () => {
  const element = Avatar({ uri: "default:pig", name: "Test B" });
  expect((element.props.children as Branch).type).toBe(DEFAULT_AVATARS.pig);
});

it("replaces a failed image with initials and keys the loader by URI", () => {
  state.failed = false;
  type Loader = ReactElement<{ uri: string; fallback: ReactNode }, (props: { uri: string; fallback: ReactNode }) => Branch>;
  const build = (uri: string) => Avatar({ uri, name: "Test B" }).props.children as Loader;
  const first = build("https://example.com/b.png");
  const image = first.type(first.props);
  expect(image.props.source).toEqual({ uri: "https://example.com/b.png" });
  image.props.onError?.();
  expect(first.type(first.props).props.children).toBe("TB");
  expect(build("https://example.com/new.png").key).not.toBe(first.key);
});
