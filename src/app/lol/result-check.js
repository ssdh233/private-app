// lol pick の勝ち/負けボタン用: 押した3秒後に裏で OP.GG を更新して最新の試合を取り
// (lane / review と共通のデータに保存)、押した記録と違えばダイアログで知らせる
import { useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";
import { loadStore, saveStore, syncGames } from "./games";

const DELAY = 3000; // 押してから始めるまで。その間にまた押したら最後の1回だけにする
const RETRIES = 5; // 試合がまだ OP.GG に出ていないときに取り直す回数
const RETRY_WAIT = 60 * 1000; // OP.GG の更新は2分に1回まで
// 押した記録と照らし合わせる試合: 押した時刻の前 RECENT 以内に終わった試合
const RECENT = 30 * 60 * 1000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const gameEnd = (g) => Date.parse(g.at) + (g.length ?? 0) * 1000;

// 戻り値 check({ name, champ, win }) を押したときに呼ぶ (champ: Riot の数値 ID、不明なら null)
// cancel() で待っている照らし合わせをやめる
export function useResultCheck(champs) {
  const session = useSession();
  const userId = (supabase && session?.user.id) || null;
  const timer = useRef(null);
  const gen = useRef(0); // 押すたびに進める。古い押下の照らし合わせは途中でやめる
  const ctx = useRef({ userId, champs });
  useEffect(() => {
    ctx.current = { userId, champs };
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  const cancel = () => {
    clearTimeout(timer.current);
    gen.current++;
  };
  const check = (expected) => {
    cancel();
    const my = gen.current;
    const at = Date.now();
    timer.current = setTimeout(() => {
      run(() => gen.current === my, { ...expected, at }, ctx).catch((e) =>
        console.warn("勝敗の照らし合わせに失敗:", e)
      );
    }, DELAY);
  };
  return { check, cancel };
}

async function run(alive, expected, ctx) {
  let store = await loadStore(ctx.current.userId);
  for (let i = 0; i < RETRIES; i++) {
    if (!alive()) return;
    store = await syncGames(store, undefined, { renew: true });
    await saveStore(store, ctx.current.userId);
    if (!alive()) return;
    const game = store.games.find((g) => {
      const end = gameEnd(g);
      return end <= expected.at + 60 * 1000 && end >= expected.at - RECENT;
    });
    if (game) {
      const champOk = expected.champ == null || game.champ === expected.champ;
      if (!champOk || game.win !== expected.win) {
        const name = ctx.current.champs[game.champ]?.name ?? `#${game.champ}`;
        const result = (win) => (win ? "勝ち" : "負け");
        alert(
          `OP.GG の最新の試合と記録が違います\n` +
            `記録: ${expected.name} ${result(expected.win)}\n` +
            `OP.GG: ${name} ${result(game.win)}`
        );
      }
      return;
    }
    // まだ試合が出ていない: 少し待って取り直す
    await sleep(RETRY_WAIT);
  }
}
