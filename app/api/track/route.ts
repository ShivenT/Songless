import { NextRequest, NextResponse } from "next/server";
import { getTrack } from "@/lib/deezer";

export async function GET(req: NextRequest) {
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!id) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  try {
    const track = await getTrack(id);
    return NextResponse.json(track, { headers: { "Cache-Control": "public, s-maxage=86400" } });
  } catch {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
}
