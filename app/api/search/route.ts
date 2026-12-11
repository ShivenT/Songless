import { NextRequest, NextResponse } from "next/server";
import { searchTracks } from "@/lib/deezer";

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return NextResponse.json({ results: [] });
  try {
    const answer = Number(req.nextUrl.searchParams.get("a")) || undefined;
    const results = await searchTracks(q, 8, answer);
    return NextResponse.json(
      { results },
      { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
    );
  } catch {
    return NextResponse.json({ results: [], error: "search_failed" }, { status: 502 });
  }
}
