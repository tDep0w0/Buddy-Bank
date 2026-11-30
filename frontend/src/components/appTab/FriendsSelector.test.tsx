import React, { type ReactElement } from "react";
import { expect, it, vi } from "vitest";
import FriendsSelector from "./FriendsSelector";
import { tokensFor } from "../../theme/tokens";

vi.mock("react-native", () => ({ FlatList: "FlatList", Pressable: "Pressable", Text: "Text", View: "View" }));
vi.mock("@expo/vector-icons", () => ({ Ionicons: "Ionicons" }));
vi.mock("@/theme/themeContext", () => ({ useTheme: () => ({ tokens: tokensFor("light") }) }));
vi.mock("./common/Avatar", () => ({ Avatar: "Avatar" }));

it("renders the selected full name and shared avatar with accessible removal", () => {
  const friend = { id: "b", name: "Test B", username: "test_b", image_url: "default:pig" };
  const onToggle = vi.fn();
  const list = FriendsSelector({ friends: [], selected: [friend], header: <></>, emptyLabel: "No matching friends", disabled: false, onToggle });
  expect(list.props.ListEmptyComponent.props.children).toBe("No matching friends");
  const rendered = FriendsSelector({ friends: [friend], selected: [friend], header: <></>, emptyLabel: "Empty", disabled: false, onToggle });
  const selected = rendered.props.ListHeaderComponent.props.children[1].props.children[1][0] as ReactElement<{
    accessibilityLabel: string; children: ReactElement<{ uri?: string; children?: string }>[]; onPress: () => void;
  }>;
  expect(selected.props.accessibilityLabel).toBe("Remove Test B");
  expect(selected.props.children[0].props.uri).toBe("default:pig");
  expect(selected.props.children[1].props.children).toBe("Test B");
  expect(rendered.props.renderItem({ item: friend }).props.accessibilityLabel).toBe("Test B");
  selected.props.onPress();
  expect(onToggle).toHaveBeenCalledWith("b");
});
