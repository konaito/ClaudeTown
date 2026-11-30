import { describe, expect, test } from "bun:test";
import { deltaOf, mergeConv, KEEP_CONV, sentItem, ageCommands, nextCommandAge, CMD_SETTLE_MS, savedLabel, elapsedText, liveSummary, sameLive, settlePending, answerPending, withNotes, withQueued, convFailed, pendingOf, addPending, updatePending, dropPending, type Live, type PendingItem, type PendingBy } from "./conv";
import type { ConvItem } from "./model";
import { simplify } from "./webConv";

const item = (n: number): ConvItem => ({ role: "assistant", text: `t${n}`, n });

describe("mergeConv", () => {
  test("増えていなければ同じ配列を返す（描き直さない）", () => {
    const prev = [item(0), item(1)];
    expect(mergeConv(prev, { items: [], total: 2, reset: false })).toBe(prev);
  });
  test("増えた分を後ろに足し、上限を超えた分は前から捨てる", () => {
    const prev = Array.from({ length: KEEP_CONV }, (_, i) => item(i));
    const next = mergeConv(prev, { items: [item(KEEP_CONV)], total: KEEP_CONV + 1, reset: false });
    expect(next.length).toBe(KEEP_CONV);
    expect(next[0].n).toBe(1);
    expect(next[KEEP_CONV - 1].n).toBe(KEEP_CONV);
    // 前からある項目は同じもの（吹き出しの memo が効く）
    expect(next[0]).toBe(prev[1]);
  });
  test("同じ差分が2回届いても足すのは1回", () => {
    const d = { items: [item(2)], total: 3, reset: false };
    const once = mergeConv([item(0), item(1)], d);
    expect(mergeConv(once, d)).toBe(once);
    expect(once.map((x) => x.n)).toEqual([0, 1, 2]);
  });
  test("reset なら置き換える", () => {
    const next = mergeConv([item(0)], { items: [item(5), item(6)], total: 7, reset: true });
    expect(next.map((x) => x.n)).toEqual([5, 6]);
  });
});

describe("deltaOf", () => {
  const all: ConvItem[] = Array.from({ length: 100 }, (_, i) => ({ role: "user", text: `u${i}` }));
  test("初めては最後の上限分を reset で", () => {
    const d = deltaOf(all, null);
    expect(d.reset).toBe(true);
    expect(d.items.length).toBe(KEEP_CONV);
    expect(d.items[0].n).toBe(100 - KEEP_CONV);
    expect(d.total).toBe(100);
  });
  test("持っている分のあとだけ", () => {
    expect(deltaOf(all, 100).items).toEqual([]);
    expect(deltaOf(all, 98).items.map((x) => x.n)).toEqual([98, 99]);
  });
});

test("保存した時刻は、今日なら時刻だけ、別の日なら日付も付ける", () => {
  const at = new Date(2026, 10, 13, 9, 5).getTime();
  expect(savedLabel(at, new Date(2026, 10, 13, 23, 0).getTime())).toBe("09:05");
  expect(savedLabel(at, new Date(2026, 10, 14, 0, 1).getTime())).toBe("11/13 09:05");
});

describe("今の動き（#59）", () => {
  const base: Live = { tools: [], last: "result", last_at: "2026-11-13T07:00:00.000Z", turn_at: 1000 };
  test("道具が無ければ考え中で、最後の出来事から数える", () => {
    expect(liveSummary(base)).toEqual({ label: "考え中", heads: [], since: Date.parse("2026-11-13T07:00:00.000Z") });
  });
  test("考え中は、ターンの始まりより前からは数えない", () => {
    expect(liveSummary({ ...base, last: "text", last_at: 100, turn_at: 5000 }).since).toBe(5000);
  });
  test("道具が1つならその中身、複数なら種類ごとの件数と新しい順の頭", () => {
    const one = { ...base, tools: [{ id: "a", kind: "シェル", text: "コマンド: git status", at: 5 }] };
    expect(liveSummary(one)).toEqual({ label: "コマンド: git status", heads: [], since: 5 });
    const many = { ...base, tools: [
      { id: "a", kind: "シェル", text: "コマンド: a", at: 5 },
      { id: "b", kind: "ccn", text: "send_message: x", at: 6 },
      { id: "c", kind: "シェル", text: "コマンド: c", at: 7 },
      { id: "d", kind: "ccn", text: "send_message: y", at: 8 },
    ] };
    expect(liveSummary(many)).toEqual({ label: "シェル2件・ccn 2件を実行中", heads: ["send_message: y", "コマンド: c", "send_message: x"], since: 5 });
  });
  test("経過の書き方", () => {
    expect(elapsedText(-5)).toBe("0秒");
    expect(elapsedText(22_400)).toBe("22秒");
    expect(elapsedText(65_000)).toBe("1分5秒");
    expect(elapsedText(3_720_000)).toBe("1時間2分");
  });
  test("中身が同じなら同じとみなす", () => {
    expect(sameLive(base, { ...base })).toBe(true);
    expect(sameLive(base, { ...base, last: "tool" })).toBe(false);
    expect(sameLive(null, undefined)).toBe(true);
  });
});

describe("settlePending（#69）", () => {
  const u = (n: number, text: string): ConvItem => ({ role: "user", text, n });
  const p = (text: string, after: number): PendingItem => ({ role: "user", text, pending: true, after });
  test("会話に出た文の仮の項目を消す。出ていなければ同じ配列", () => {
    const pend = [p("一通目", 4)];
    expect(settlePending([u(3, "前"), item(4)], pend)).toBe(pend);
    expect(settlePending([item(4), u(5, "一通目")], pend)).toEqual([]);
  });
  test("改行や行末の空白の違いは同じ文とみなす", () => {
    expect(settlePending([u(5, "/a/b.png \n\nこれ見て")], [p("/a/b.png\nこれ見て ", 4)])).toEqual([]);
  });
  test("画像のパスが会話で [Image #3] になっていても同じ文とみなす", () => {
    const sent = "/Users/me/.family-computing/attachments/drop-20261114-054022-9dae-スクリーンショット-2026-11-14-14.50.00.png \n（ドロップの確認）見て";
    expect(settlePending([u(5, "[Image #3]\n（ドロップの確認）見て")], [p(sent, 4)])).toEqual([]);
    // 読めなかったパスはそのまま残る（2026-11-14 の meta）
    const tmp = "/var/folders/lp/x/T/TemporaryItems/NSIRD_screencaptureui_GJ7Y9w/スクリーンショット\\ 2026-11-14\\ 14.20.54.png \n\nこれ挙動がおかしいぞ";
    expect(settlePending([u(5, tmp)], [p(tmp, 4)])).toEqual([]);
    // パスでない「x.png」は文として比べる
    expect(settlePending([u(5, "[Image #1] b.png を見て")], [p("/a/x.png a.png を見て", 4)]).length).toBe(1);
    // 長い1語でも遅くならない
    const t0 = performance.now();
    settlePending([u(5, "a".repeat(20000))], [p("/" + "b".repeat(20000), 4)]);
    expect(performance.now() - t0).toBeLessThan(200);
    // パスだけが違う文は同じとみなすが、本文が違えば消さない
    const pend = [p("/a/b.png\nこれ見て", 4)];
    expect(settlePending([u(5, "[Image #1]\nあれ見て")], pend)).toBe(pend);
  });
  // 今の送り方は ! の文に仮の吹き出しを足さない（usePanelSend の plain、Panel の useBoot）。足すようにしたときに、
  // 会話に出た文と突き合わせて消せることを確かめておく
  test("! のシェルの入力は、打った文と同じ形で会話に出るので突き合わせられる（#254）", () => {
    const line = (body: string) => ({ type: "user", timestamp: "2026-11-23T01:02:03.000Z", message: { role: "user", content: `<bash-input>${body}</bash-input>` } });
    const shown = (body: string) => simplify(line(body)).map((x) => ({ ...x, n: 5 }) as ConvItem);
    expect(settlePending(shown("ls"), [p("!ls", 4)])).toEqual([]);
    expect(settlePending(shown(" git status"), [p("! git status", 4)])).toEqual([]);
  });
  test("送り始める前の同じ文では消さない", () => {
    const pend = [p("はい", 5)];
    expect(settlePending([u(5, "はい")], pend)).toBe(pend);
  });
  test("同じ文を2回送ったら、会話に出た数だけ消す", () => {
    const pend = [p("はい", 4), p("はい", 4)];
    expect(settlePending([u(5, "はい")], pend)).toEqual([pend[1]]);
  });
  test("後に送った文が出たら、前に送った仮の項目も消す（後の文より下に残さない）", () => {
    // 1通目は会話では形が変わって突き合わせられない（[Image #1] にされたなど）、2通目は出た、3通目はまだ
    const pend = [p("/tmp/a.png これ見て", 4), p("先に送ったやつ", 4), p("三通目", 4)];
    const items = [item(4), u(5, "[Image #1] これ見て"), item(6), u(7, "先に送ったやつ")];
    expect(settlePending(items, pend)).toEqual([pend[2]]);
  });
});

describe("answerPending（#55）", () => {
  const p = (text: string, after: number): PendingItem => ({ role: "user", text, pending: true, after });
  // -p の子の会話には、送った文の user が出ない（2026-11-21 に ccn の messages で確認。出るのは assistant と result だけ）
  test("返事（assistant）が after より後に出たら、仮の印を外して残す", () => {
    const pend = [p("やって", 4)];
    const out = answerPending([item(4), item(5)], pend);
    expect(out).toEqual([{ ...pend[0], pending: false }]);
  });
  test("返事がまだなら同じ配列。after 以前の assistant では外さない", () => {
    const pend = [p("やって", 4)];
    expect(answerPending([item(3), item(4)], pend)).toBe(pend);
  });
  test("外れた項目は後から settlePending でも消えず、user が会話に出たら消える", () => {
    const answered = answerPending([item(5)], [p("やって", 4)]);
    expect(settlePending([item(5)], answered)).toBe(answered);
    expect(settlePending([item(5), { role: "user", text: "やって", n: 6 }], answered)).toEqual([]);
  });
});

describe("セッションごとの送ったばかりの文（#178）", () => {
  const p = (text: string, after: number): PendingItem => ({ role: "user", text, pending: true, after });
  test("A の id で足すと、B の一覧は変わらない", () => {
    const b = [p("B に送った", 2)];
    const prev: PendingBy = { B: b };
    const next = addPending(prev, "A", p("A に送った", 4));
    expect(pendingOf(next, "B")).toBe(b);
    expect(pendingOf(next, "A").map((x) => x.text)).toEqual(["A に送った"]);
  });
  test("無い id と undefined は、いつも同じ空の配列を返す（描き直さない）", () => {
    const by: PendingBy = { A: [p("x", 0)] };
    expect(pendingOf(by, "B")).toEqual([]);
    expect(pendingOf(by, "B")).toBe(pendingOf({}, undefined));
  });
  test("変わらなければ同じものを返し、空になった id は消す", () => {
    const by: PendingBy = { A: [p("一通目", 4)], B: [p("B", 1)] };
    expect(updatePending(by, "A", (x) => x)).toBe(by);
    expect(updatePending(by, "C", (x) => x)).toBe(by);
    const items: ConvItem[] = [{ role: "user", text: "一通目", n: 5 }];
    const next = updatePending(by, "A", (x) => settlePending(items, x));
    expect("A" in next).toBe(false);
    expect(next.B).toBe(by.B);
  });
  test("A に戻って取り直した会話に送った文が出たら、A の仮の項目が消える", () => {
    // 送ってすぐ B に替えたので、A の分は A のところに入っている
    const by = addPending({}, "A", p("A に送った", 4));
    const itemsA: ConvItem[] = [item(3), item(4), { role: "user", text: "A に送った", n: 5 }];
    expect(pendingOf(updatePending(by, "A", (x) => settlePending(itemsA, x)), "A")).toEqual([]);
  });
  test("dropPending はその id の分だけ捨てる", () => {
    const by: PendingBy = { A: [p("a", 0)], B: [p("b", 0)] };
    const next = dropPending(by, "A");
    expect(pendingOf(next, "A")).toEqual([]);
    expect(next.B).toBe(by.B);
    expect(dropPending(next, "A")).toBe(next);
  });
});

describe("withNotes（#97）", () => {
  const it = (n: number) => ({ role: "assistant" as const, text: `a${n}`, n });
  const note = (after: number) => ({ role: "event" as const, kind: "command" as const, text: `/x ${after}`, after, at: `t${after}` });
  test("実行したときの最後の番号の後ろに置く", () => {
    expect(withNotes([it(1), it(2), it(3)], [note(2)]).map((x) => x.text)).toEqual(["a1", "a2", "/x 2", "a3"]);
  });
  test("後ろに何も無ければ末尾、送ったばかりの項目の前", () => {
    expect(withNotes([it(1)], [note(1)]).map((x) => x.text)).toEqual(["a1", "/x 1"]);
    expect(withNotes([it(1), { role: "user", text: "仮", pending: true }], [note(1)]).map((x) => x.text)).toEqual(["a1", "/x 1", "仮"]);
  });
  test("印が無ければ同じ配列を返す", () => {
    const xs = [it(1)];
    expect(withNotes(xs, [])).toBe(xs);
  });
});

describe("withQueued（順番待ち）", () => {
  const q: ConvItem[] = [{ role: "user", text: "一回オンにしたけど、開き直す？", at: "2026-11-22T11:49:56.503Z" }, { role: "user", text: "こんにちは", from: "from local via konaito-pro", at: "t2" }];
  const sent: PendingItem = { role: "user", text: "こんにちは", pending: true, at: "t1", after: 3 };
  const other: PendingItem = { role: "user", text: "別の文", pending: true, at: "t1", after: 3 };
  test("作業中は待ちの文を印付きで出し、このアプリから送った同じ文の仮の項目は待ちに置き換える", () => {
    const r = withQueued([sent, other], q, true);
    expect(r.queued.map((x) => [x.text, x.queued, x.pending])).toEqual([["一回オンにしたけど、開き直す？", true, true], ["こんにちは", true, true]]);
    expect(r.waiting).toEqual([other]);
  });
  test("止まっているとき、待ちが無いときは何も足さず、仮の項目もそのまま", () => {
    const w = [sent];
    expect(withQueued(w, q, false)).toEqual({ waiting: w, queued: [] });
    expect(withQueued(w, undefined, true).waiting).toBe(w);
  });
});

describe("convFailed（取得の失敗を画面に出す条件）", () => {
  test("1回の失敗では出さない。続けて CONV_ERR_AFTER 回失敗したら出す", () => {
    expect(convFailed(0)).toBe(false);
    expect(convFailed(1)).toBe(false);
    expect(convFailed(2)).toBe(true);
    expect(convFailed(5)).toBe(true);
  });
});

describe("/ のコマンドの仮の項目（#338）", () => {
  const u = (n: number, text: string): ConvItem => ({ role: "user", text, n });
  test("記録に「/名前 引数」の文で出たら消す。別名は元の名前と同じとみなす", () => {
    expect(settlePending([u(5, "/ct338ping")], [sentItem("/ct338ping", 4, 0)])).toEqual([]);
    expect(settlePending([u(5, "/rename ct338a")], [sentItem("/rename  ct338a ", 4, 0)])).toEqual([]);
    expect(settlePending([u(5, "/clear")], [sentItem("/reset", 4, 0)])).toEqual([]);
    expect(settlePending([u(5, "/background 続けて")], [sentItem("/bg 続けて", 4, 0)])).toEqual([]);
    // 別名でない別のコマンドは消さない
    expect(settlePending([u(5, "/compact")], [sentItem("/clear", 4, 0)]).length).toBe(1);
  });
  test("送って15秒たっても出ず、作業中でなければ、印を外して残す", () => {
    const p = [sentItem("/rename x", 4, 1000), sentItem("ふつうの文", 4, 1000)];
    expect(ageCommands(p, 1000 + CMD_SETTLE_MS - 1, false)).toBe(p);
    expect(ageCommands(p, 1000 + CMD_SETTLE_MS, true)).toBe(p);
    const aged = ageCommands(p, 1000 + CMD_SETTLE_MS, false);
    expect(aged.map((x) => x.pending)).toEqual([false, true]);
    // 印を外した後で会話に出たら消す（二重に出ない）
    expect(settlePending([u(5, "/rename x"), u(6, "ふつうの文")], aged)).toEqual([]);
    expect(nextCommandAge(p)).toBe(1000 + CMD_SETTLE_MS);
    expect(nextCommandAge(aged)).toBeNull();
    expect(nextCommandAge([sentItem("ふつうの文", 4, 0)])).toBeNull();
    // / で始まっても、画像のパスで始まる文はコマンドでないので古くしない
    const path = [sentItem("/a/b.png これ見て", 4, 0)];
    expect(ageCommands(path, CMD_SETTLE_MS * 2, false)).toBe(path);
    expect(nextCommandAge(path)).toBeNull();
  });
});
