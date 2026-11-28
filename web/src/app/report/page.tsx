import type { Metadata } from "next";
import { ReportView } from "@/components/report/ReportView";

export const metadata: Metadata = { title: "Assurance report" };

export default function Page() {
  return <ReportView />;
}
