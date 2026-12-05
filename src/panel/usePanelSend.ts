import { useRef, useState } from "react";
import { call as invoke } from "../bridge";
import type { Agent, ConvItem } from "../model";
import { sentItem as pendingOf, type PendingItem } from "../conv";
import { BUILTINS, opensDialog } from "../composer/commands";
import { isSlashCommand } from "../composer/edit";
import { clearsDraft, type SendFrom } from "./draft";
import { showsPending } from "./sendBubble";

type Opts = {
  agent: Agent | null; hasTerm: boolean; items: ConvItem[];
  setTab: (t: "term" | "talk" | "state") => void;
  /** 送った先のセッション id の仮の一覧に足す（#178） */
  addPending: (sid: string, item: PendingItem) => void; setText: (v: string | ((now: string) => string)) => void;
  stick: React.MutableRefObject<boolean>; convKick: React.MutableRefObject<() => void>;
  onSent: (a: Agent) => void; onError: (m: string) => void;
  /** 起動前に送って Rust が預かったとき（起動の見張りを読み直させる） */
  onQueued: () => void;
};

/** パネルからの送信。send は毎回の描画で作り直す（busy や items を読むため）。agent が無いときは何も送らない */
export function usePanelSend({ agent, hasTerm, items, setTab, addPending, setText, stick, convKick, onSent, onError, onQueued }: Opts) {
  const [busy, setBusy] = useState(false);
  // 今パネルで開いているセッション（#178）。await の間に別の子へ切り替えたら、送った先と違う
  const shownId = useRef(agent?.id);
  shownId.current = agent?.id;
  /** from は送った文の出どころ。入力欄の下書きを消すのは、入力欄から送ったときだけ（#182、draft.ts） */
  const send = async (body: string, from: SendFrom) => {
    if (!agent || !body.trim() || busy) return false;
    setBusy(true);
    const to = agent.id;
    // タブ、一番下への送り、会話の取り直しは、送った先を開いたままのときだけ効かせる（#178）
    const here = () => shownId.current === to;
    const after = items[items.length - 1]?.n ?? -1;
    // アプリが立てたセッションは、どの文も端末の入力欄へ貼って Enter を押す（CLI に打ったのと同じ）。
    // Claude Town の外で起動したセッション（端末が無い）は send_direct に渡す。Rust が受信ソケットで送る（#156）
    const plain = !(body.startsWith("!") || isSlashCommand(body));
    // 起動前で Rust が預かったか。預かったときは「届けた」と言わない（会話の末尾に「起動したら送る」が出る）
    let queued = false;
    try {
      if (hasTerm) {
        // アプリが立てた端末: claude の起動前（信頼の確認の画面を含む）なら、Rust が預かって起動したら送る（composer.rs の send_or_queue）。
        // 預かった文は会話の末尾に「起動したら送る」として出す（Panel が boot_status から出す）
        const r = await invoke<{ queued?: boolean } | null>("send_or_queue", { sessionId: agent.id, text: body });
        queued = !!r?.queued;
        if (queued) onQueued();
        else {
          // 画面を開くコマンド（/model など）は、ターミナルで操作してもらう
          if (!plain && opensDialog(body, BUILTINS) && here()) setTab("term");
          // / のコマンドとスキルにも出す（#338、sendBubble.ts）。記録に載ったら本物に置き換わる
          if (showsPending(body)) addPending(to, pendingOf(body, after));
        }
      } else {
        // Claude Town の外で起動したセッション（Rust が受信ソケットで送る、#156）
        await invoke("send_direct", { sessionId: agent.id, text: body });
        if (!plain && opensDialog(body, BUILTINS) && here()) setTab("term");
        if (showsPending(body)) addPending(to, pendingOf(body, after));
      }
      // 送るのを待つ間に打ち足した文を消さないよう、空にするかはその時点の入力欄の中身で決める
      setText((now) => (clearsDraft(from, body, now) ? "" : now));
      if (here()) {
        stick.current = true;
        // 返事が来るまでは間隔を縮めて取る（#5）
        convKick.current();
      }
      if (!queued) onSent(agent);
      return true;
    } catch (e) {
      onError(`${agent.name} に届かなかった: ${e}`);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, send };
}
