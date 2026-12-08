import type { Metadata } from "next";
import ConfirmEmail from "@/components/ConfirmEmail";

export const metadata: Metadata = { title: "メールアドレスの確認 | かいおき", robots: { index: false } };

export default function Page() {
  return <ConfirmEmail />;
}
