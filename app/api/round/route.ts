import { NextRequest, NextResponse } from "next/server";
import { POOLS, CHART_IDS, isGenre } from "@/lib/songs";
import { dayNumber, dailyIndex } from "@/lib/daily";
import { resolveEntry, chartTrackIds } from "@/lib/deezer";

export const dynamic = "force-dynamic";

// GET /api/round?genre=top&mode=daily
//   Today's song. Uses only the fixed list in lib/songs.ts and the UTC date, so it's the same for everyone.
// GET /api/round?genre=top&mode=unlimited&seen=p3,c123
//   A random song from the fixed list plus the current Deezer chart, skipping recently played keys.
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const genre = sp.get("genre");
  if (!isGenre(genre)) return NextResponse.json({ error: "bad_genre" }, { status: 400 });
  const pool = POOLS[genre];

  if (sp.get("mode") === "daily") {
    const day = dayNumber();
    // If today's entry can't be found on Deezer, fall forward deterministically.
    for (let k = 0; k < 5; k++) {
      const idx = dailyIndex(genre, day + k * 1000);
      const id = await resolveEntry(pool[idx]).catch(() => null);
      if (id) {
        return NextResponse.json({ id, day }, { headers: { "Cache-Control": "public, s-maxage=60" } });
      }
    }
    return NextResponse.json({ error: "unavailable" }, { status: 502 });
  }

  // Unlimited: curated list + live chart, de-duplicated after resolving.
  const seen = new Set((sp.get("seen") ?? "").split(",").filter(Boolean));
  const chart = await chartTrackIds(CHART_IDS[genre]).catch(() => [] as number[]);
  type Cand = { key: string; entry?: string; id?: number };
  const all: Cand[] = [
    ...pool.map((entry, i) => ({ key: `p${i}`, entry })),
    ...chart.map((id) => ({ key: `c${id}`, id })),
  ];
  let candidates = all.filter((c) => !seen.has(c.key));
  if (candidates.length === 0) candidates = all;
  for (let k = 0; k < 6 && candidates.length; k++) {
    const pick = candidates.splice(Math.floor(Math.random() * candidates.length), 1)[0];
    const id = pick.id ?? (await resolveEntry(pick.entry!).catch(() => null));
    if (id && !seen.has(`c${id}`)) {
      return NextResponse.json({ id, key: pick.key }, { headers: { "Cache-Control": "no-store" } });
    }
  }
  return NextResponse.json({ error: "unavailable" }, { status: 502 });
}
