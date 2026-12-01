import { withIcons } from "@/lib/icons";
import { esc } from "@/lib/logic";

/** 文字の中の絵文字をオリジナルアイコンにして表示する */
export default function Tx({ s, size = 18 }: { s: string; size?: number }) {
  return <span className="tx" dangerouslySetInnerHTML={{ __html: withIcons(esc(s), size) }} />;
}
