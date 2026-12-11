import { NextRequest, NextResponse } from "next/server";
import { POOLS, isGenre } from "@/lib/songs";
import { dayNumber, dailyIndex } from "@/lib/daily";
import { resolveEntry } from "@/lib/deezer";

export const dynamic = "force-dynamic";

// GET /api/round?genre=top&mode=daily           -> today's song
// GET /api/round?genre=top&mode=unlimited&seen=1,2 -> random song not in "seen" (pool indexes)
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const genre = sp.get("genre");
  if (!isGenre(genre)) return NextResponse.json({ error: "bad_genre" }, { status: 400 });
  const pool = POOLS[genre];

  if (sp.get("mode") === "daily") {
    const day = dayNumber();
    // If today's entry can't be found on Deezer, fall forward to the next one in the cycle.
    for (let k = 0; k < 5; k++) {
      const idx = dailyIndex(genre, day + k * 1000);
      const id = await resolveEntry(pool[idx]).catch(() => null);
      if (id) {
        return NextResponse.json(
          { id, day },
          { headers: { "Cache-Control": "public, s-maxage=60" } },
        );
      }
    }
    return NextResponse.json({ error: "unavailable" }, { status: 502 });
  }

  const seen = new Set((sp.get("seen") ?? "").split(",").filter(Boolean).map(Number));
  let candidates = pool.map((_, i) => i).filter((i) => !seen.has(i));
  if (candidates.length === 0) candidates = pool.map((_, i) => i);
  for (let k = 0; k < 5 && candidates.length; k++) {
    const pick = candidates.splice(Math.floor(Math.random() * candidates.length), 1)[0];
    const id = await resolveEntry(pool[pick]).catch(() => null);
    if (id) return NextResponse.json({ id, index: pick }, { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ error: "unavailable" }, { status: 502 });
}
