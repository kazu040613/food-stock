import type { Metadata } from "next";
import AdminApp from "@/components/AdminApp";

export const metadata: Metadata = {
  title: "404: This page could not be found.",
  robots: { index: false },
};

export default function Page() {
  return <AdminApp />;
}
