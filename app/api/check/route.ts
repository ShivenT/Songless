import { NextRequest, NextResponse } from "next/server";
import { getTrack, norm } from "@/lib/deezer";

// GET /api/check?answer=<id>&guess=<id> -> { result: "correct" | "artist" | "wrong" }
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const answer = Number(sp.get("answer"));
  const guess = Number(sp.get("guess"));
  if (!answer || !guess) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  if (answer === guess) return NextResponse.json({ result: "correct" });
  try {
    const [a, g] = await Promise.all([getTrack(answer), getTrack(guess)]);
    const sameArtist = a.artists.some((x) => g.artists.some((y) => norm(x) === norm(y)));
    const sameTitle = norm(a.title) === norm(g.title);
    const result = sameTitle && sameArtist ? "correct" : sameArtist ? "artist" : "wrong";
    return NextResponse.json({ result });
  } catch {
    return NextResponse.json({ error: "check_failed" }, { status: 502 });
  }
}
