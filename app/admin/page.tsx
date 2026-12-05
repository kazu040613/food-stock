import type { Metadata } from "next";
import AdminApp from "@/components/AdminApp";

export const metadata: Metadata = {
  title: "かいおき 管理",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <AdminApp />;
}
