"use client";

import { useEffect, useState } from "react";
import Ico from "./Ico";
import { iconSvg, SPIN_POOL } from "@/lib/icons";

/** 起動中にくるくる回る絵(毎回ランダムで食品・日用品のどれか) */
export default function Spinner({ size = 64 }: { size?: number }) {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => { setId(SPIN_POOL[Math.floor(Math.random() * SPIN_POOL.length)]); }, []);
  return <div className="center"><div className="can-spin">{id && <Ico h={iconSvg(id, size)} />}</div></div>;
}
