// 中央のペインのビュー（#343）。同じ町の一覧（App の tree と agents）を、ビューごとに違う形で描く。
// 取得、選択、送信の状態は App が持ち、ビューは描き方だけを受け持つ。ビューを替えても右のチャットと端末は作り直さない。

/** family は世帯の木を空間に並べる元の町。linear は親子をインデントで並べた一覧、kanban は様子ごとの列 */
export type ViewId = "family" | "linear" | "kanban";

/** 切り替えに並べる順。ここに無いビューは選べない（保存した値も family に戻す） */
export const VIEWS: ViewId[] = ["family", "linear", "kanban"];

export const VIEW_LABEL: Record<ViewId, string> = { family: "Family", linear: "Linear", kanban: "Kanban" };

/** 最後に選んだビューの保存先。前のキーは無い。開発版と安定版は WebView の保存先が別なので混ざらない */
export const VIEW_KEY = "claude-town.view";

/** 保存した値を読む。知らない値や、まだ選べないビューは family（初めての人と前の版から上げた人も family） */
export function parseView(v: string | null, views: readonly ViewId[] = VIEWS): ViewId {
  return views.includes(v as ViewId) ? (v as ViewId) : "family";
}

export function savedView(): ViewId {
  try { return parseView(localStorage.getItem(VIEW_KEY)); } catch { return "family"; }
}

export function saveView(v: ViewId) {
  try { localStorage.setItem(VIEW_KEY, v); } catch { /* 保存できなくても今の表示は替える */ }
}
