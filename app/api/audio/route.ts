import { NextRequest, NextResponse } from "next/server";
import { getPreviewUrl } from "@/lib/deezer";

// Streams the 30-second Deezer preview through our own domain so the browser
// can decode it with the Web Audio API (needed for an exact 0.1 s snippet).
export async function GET(req: NextRequest) {
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!id) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  try {
    const url = await getPreviewUrl(id);
    const upstream = await fetch(url, { cache: "no-store" });
    if (!upstream.ok || !upstream.body) throw new Error("upstream " + upstream.status);
    return new NextResponse(upstream.body, {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "public, max-age=3600, s-maxage=86400",
      },
    });
  } catch {
    return NextResponse.json({ error: "audio_unavailable" }, { status: 502 });
  }
}
