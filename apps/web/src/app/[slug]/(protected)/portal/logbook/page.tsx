import type { Metadata } from "next";

import { PilotLogbook } from "@/components/pilot-logbook";

export const metadata: Metadata = { title: "Logbook" };

export default async function LogbookPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <PilotLogbook slug={slug} />;
}
