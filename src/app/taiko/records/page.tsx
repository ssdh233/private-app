"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** 一覧 used to be here; it is now /taiko itself. */
export default function TaikoRecordsPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/taiko");
  }, [router]);
  return null;
}
