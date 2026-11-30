import { describe, expect, test } from "bun:test";
import { showsPending } from "./sendBubble";

describe("showsPending（#338）", () => {
  test("ふつうの文には出す", () => {
    expect(showsPending("こんにちは")).toBe(true);
    // / で始まっても、パスはコマンドでない
    expect(showsPending("/a/b.png これ見て")).toBe(true);
  });
  test("コマンドだけの文とスキルにも、送った時点で出す", () => {
    expect(showsPending("/compact")).toBe(true);
    expect(showsPending("/clear")).toBe(true);
    expect(showsPending("/code-review")).toBe(true);
    expect(showsPending("/ct338ping")).toBe(true);
    expect(showsPending("/pstack:correct 直して")).toBe(true);
    expect(showsPending("/goal 全部やって")).toBe(true);
  });
  test("画面を開くコマンドには出さない（ターミナルのタブへ移り、記録に残らないことがある）", () => {
    expect(showsPending("/model")).toBe(false);
    expect(showsPending("/context")).toBe(false);
    expect(showsPending("/config")).toBe(false);
    // 引数があれば画面を開かないもの
    expect(showsPending("/config theme=light")).toBe(true);
  });
  test("! のシェルには出さない（今までどおり）", () => {
    expect(showsPending("!ls")).toBe(false);
  });
});
