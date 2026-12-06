import type { Metadata } from "next";
import DictApp from "@/components/DictApp";
import MfaGate from "@/components/MfaGate";

export const metadata: Metadata = {
  title: "バーコード辞書づくり",
  description: "商品のバーコードと名前を登録して、みんなの辞書を育てる",
  manifest: "/touroku.webmanifest",
  appleWebApp: { capable: true, title: "辞書づくり", statusBarStyle: "default" },
};

export default function Page() {
  return <MfaGate><DictApp /></MfaGate>;
}
