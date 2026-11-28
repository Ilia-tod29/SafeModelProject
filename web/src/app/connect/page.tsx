import type { Metadata } from "next";
import { ConnectMock } from "@/components/ConnectMock";

export const metadata: Metadata = { title: "Connect your model" };

export default function Page() {
  return <ConnectMock />;
}
