import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { imageProcessingStatus, storageDriver } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Platform admin only: checks the server's image processing and storage setup.
export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "PLATFORM_ADMIN") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const report = process.report?.getReport?.() as { header?: { glibcVersionRuntime?: string } } | undefined;
  return NextResponse.json({
    images: await imageProcessingStatus(),
    storage: storageDriver(),
    node: process.version,
    platform: `${process.platform}-${process.arch}`,
    glibc: report?.header?.glibcVersionRuntime ?? null,
  });
}
