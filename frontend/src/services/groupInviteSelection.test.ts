import { expect, it } from "vitest";
import { groupInviteSelection } from "./groupInviteSelection";

const rows = [
  { id: "b", realname: " Test B ", username: "friend_b", image_url: "default:pig" },
  { id: "c", realname: "Test C", username: "friend_c", image_url: null },
];

it("keeps the full name and avatar identical in the selected preview and available row", () => {
  const { selected, available } = groupInviteSelection(rows, ["b"], "");
  expect(selected).toEqual([available[0]]);
  expect(selected[0]).toMatchObject({ name: "Test B", image_url: "default:pig" });
});

it("keeps selected friends removable while filtering the candidates by name or username", () => {
  const { selected, available } = groupInviteSelection(rows, ["b"], "FRIEND_C");
  expect(selected.map(({ id }) => id)).toEqual(["b"]);
  expect(available.map(({ id }) => id)).toEqual(["c"]);
  expect(groupInviteSelection(rows, [], "Test B").selected).toEqual([]);
});
