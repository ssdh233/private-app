// lol pick の勝ち/負けボタン用: 押した3秒後に裏で OP.GG を更新して最新の試合を取り
// (lane / review と共通のデータに保存)、押した記録と違えばダイアログで知らせる
import { useEffect, useRef, useState } from "react";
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
// cancel() で待っている照らし合わせをやめる。status は進み具合 (なにもしていないときは "")
export function useResultCheck(champs) {
  const session = useSession();
  const userId = (supabase && session?.user.id) || null;
  const timer = useRef(null);
  const gen = useRef(0); // 押すたびに進める。古い押下の照らし合わせは途中でやめる
  const [status, setStatus] = useState("");
  const clearTimer = useRef(null);
  const ctx = useRef({ userId, champs });
  useEffect(() => {
    ctx.current = { userId, champs };
  });
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      clearTimeout(clearTimer.current);
    },
    []
  );

  const cancel = () => {
    clearTimeout(timer.current);
    clearTimeout(clearTimer.current);
    gen.current++;
    setStatus("");
  };
  const check = (expected) => {
    cancel();
    const my = gen.current;
    const at = Date.now();
    const alive = () => gen.current === my;
    const report = (text) => alive() && setStatus(text);
    // 終わった表示は少しだけ残して消す
    const finish = (text) => {
      if (!alive()) return;
      setStatus(text);
      clearTimer.current = setTimeout(() => alive() && setStatus(""), 5000);
    };
    report("照合待ち…");
    timer.current = setTimeout(() => {
      run(alive, report, { ...expected, at }, ctx).then(finish, (e) => {
        console.warn("勝敗の照らし合わせに失敗:", e);
        finish(`照合エラー: ${e.message}`);
      });
    }, DELAY);
  };
  return { check, cancel, status };
}

// 戻り値は終わったときの表示
async function run(alive, report, expected, ctx) {
  let store = await loadStore(ctx.current.userId);
  for (let i = 0; i < RETRIES; i++) {
    if (!alive()) return "";
    const tries = i ? ` (${i + 1}/${RETRIES})` : "";
    report(`OP.GG を更新中…${tries}`);
    store = await syncGames(store, () => report(`試合を取得中…${tries}`), { renew: true });
    report("保存中…");
    await saveStore(store, ctx.current.userId);
    if (!alive()) return "";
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
        return "照合: 記録と違います";
      }
      return "照合: 記録と一致";
    }
    // まだ試合が出ていない: 少し待って取り直す
    if (i < RETRIES - 1) {
      report(`OP.GG に試合が出るのを待っています… (${i + 1}/${RETRIES})`);
      await sleep(RETRY_WAIT);
    }
  }
  return "照合: OP.GG に試合が見つかりません";
}
