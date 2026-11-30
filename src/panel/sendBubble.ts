import { BUILTINS, opensDialog } from "../composer/commands";
import { isSlashCommand } from "../composer/edit";

/**
 * 送った文に、送れた時点で仮の吹き出しを出すか（#338）。ふつうの文と、/ のコマンドとスキルに出す。
 * 以前は / の文に出さず、Claude Code の記録に載って会話を取り直すまで（送った直後の取り直しで載っていないと次は5秒後）何も出なかった。
 * 画面を開くコマンド（/model、/context など）はターミナルのタブへ移り、記録に残るかも決まらないので出さない。
 * ! のシェルは今までどおり出さない
 */
export function showsPending(body: string): boolean {
  if (body.startsWith("!")) return false;
  return !(isSlashCommand(body) && opensDialog(body, BUILTINS));
}
