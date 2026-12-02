import { Columns3, List, Network, type LucideIcon } from "lucide-react";
import { ICON, STROKE } from "../icons";
import { VIEW_LABEL, type ViewId } from "./view";

/** ビューのアイコン（lucide、ISC）。Family は世帯のつながり、Linear は一覧、Kanban は列 */
const VIEW_ICON: Record<ViewId, LucideIcon> = { family: Network, linear: List, kanban: Columns3 };

/**
 * 中央のペインのビューの切り替え（#343）。選んでいるビューだけを控えめな地の色で示す。
 * 選べるビューが1つなら出さない
 */
export function ViewSwitcher({ views, value, onChange }: { views: readonly ViewId[]; value: ViewId; onChange: (v: ViewId) => void }) {
  if (views.length < 2) return null;
  return (
    <div className="vs" role="radiogroup" aria-label="表示">
      {views.map((v) => {
        const I = VIEW_ICON[v];
        const on = v === value;
        return (
          <button key={v} type="button" role="radio" aria-checked={on} className={`vs-btn${on ? " on" : ""}`} data-view={v}
            title={`${VIEW_LABEL[v]} で表示する`} onClick={() => onChange(v)}>
            <I size={ICON.sm} strokeWidth={STROKE} aria-hidden />{VIEW_LABEL[v]}
          </button>
        );
      })}
    </div>
  );
}
