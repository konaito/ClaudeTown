import { describe, expect, test } from "bun:test";
import { parseView } from "./view";

describe("parseView", () => {
  test("初めて（保存が無い）は family", () => expect(parseView(null)).toBe("family"));
  test("知らない値は family", () => expect(parseView("grid")).toBe("family"));
  test("選べるビューはそのまま", () => expect(parseView("linear", ["family", "linear"])).toBe("linear"));
  test("保存してあっても、まだ選べないビューは family", () => expect(parseView("kanban", ["family", "linear"])).toBe("family"));
});
