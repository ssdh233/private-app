"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** 旧ページ (/lol-pool, /lol-stat) は /lol のタブにまとめたので、そちらへ移す */
export function LolRedirect({ tab }: { tab: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(`/lol#${tab}`);
  }, [router, tab]);
  return null;
}
