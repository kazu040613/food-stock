import type { Metadata } from "next";
import AdminApp from "@/components/AdminApp";
import MfaGate from "@/components/MfaGate";

export const metadata: Metadata = {
  title: "404: This page could not be found.",
  robots: { index: false },
};

export default function Page() {
  return <MfaGate><AdminApp /></MfaGate>;
}
