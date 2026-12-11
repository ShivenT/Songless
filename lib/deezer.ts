// Server-side helpers for the public Deezer API (no key needed).
const API = process.env.DEEZER_API_BASE || "https://api.deezer.com"; // override only for local mocking

export type Track = {
  id: number;
  title: string;
  artist: string;
  artists: string[];
  album: string;
  cover: string;
  coverSmall: string;
};

type DzTrack = {
  id: number;
  title: string;
  title_short?: string;
  preview?: string;
  readable?: boolean;
  artist: { name: string };
  contributors?: { name: string }[];
  album: { title: string; cover_medium?: string; cover_big?: string; cover_small?: string };
  error?: unknown;
};

export function toTrack(t: DzTrack): Track {
  const artists = [t.artist.name, ...(t.contributors ?? []).map((c) => c.name)];
  return {
    id: t.id,
    title: t.title,
    artist: t.artist.name,
    artists: [...new Set(artists)],
    album: t.album?.title ?? "",
    cover: t.album?.cover_big || t.album?.cover_medium || "",
    coverSmall: t.album?.cover_small || t.album?.cover_medium || "",
  };
}

async function dz<T>(path: string, revalidate: number | false): Promise<T> {
  const res = await fetch(API + path, {
    next: revalidate === false ? { revalidate: 0 } : { revalidate },
    cache: revalidate === false ? "no-store" : undefined,
    headers: { "Accept-Language": "en" },
  });
  if (!res.ok) throw new Error(`Deezer ${res.status}`);
  const json = await res.json();
  if (json?.error) throw new Error(`Deezer error: ${JSON.stringify(json.error)}`);
  return json as T;
}

export async function searchTracks(q: string, limit = 8, answerId?: number): Promise<Track[]> {
  const clean = q.replace(/"/g, " ").trim();
  // Two searches in parallel: a general one, plus one restricted to song titles.
  const [general, byTitle] = await Promise.all([
    dz<{ data: DzTrack[] }>(`/search/track?q=${encodeURIComponent(clean)}&limit=25`, 3600).catch(() => ({ data: [] as DzTrack[] })),
    dz<{ data: DzTrack[] }>(`/search/track?q=${encodeURIComponent(`track:"${clean}"`)}&limit=15`, 3600).catch(() => ({ data: [] as DzTrack[] })),
  ]);
  // Only keep songs where every word typed appears in the title or artist name.
  // Deezer also matches lyrics; this filter stops lyric searches from finding the answer.
  const words = clean.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .split(/\s+/).map((w) => w.replace(/[^a-z0-9]/g, "")).filter(Boolean);
  const matchesText = (parts: string[]) => {
    const hay = parts.join(" ").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
    return words.every((w) => hay.includes(w));
  };
  const matches = (t: DzTrack) => matchesText([t.title, t.artist.name, ...(t.contributors ?? []).map((c) => c.name)]);
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const t of [...(general.data ?? []), ...(byTitle.data ?? [])]) {
    if (!t.preview || !matches(t)) continue;
    const key = norm(t.title) + "|" + norm(t.artist.name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(toTrack(t));
    if (out.length >= limit) break;
  }

  // If what you typed matches the answer's artist (or title), the answer is always in the list,
  // even when Deezer ranks it below the cut-off. Its position varies so it doesn't give itself away.
  if (answerId) {
    const ans = await getTrack(answerId).catch(() => null);
    if (ans && matchesText([ans.title, ...ans.artists])) {
      const key = norm(ans.title) + "|" + norm(ans.artist);
      const already = out.some((t) => t.id === ans.id || norm(t.title) + "|" + norm(t.artist) === key);
      if (!already) {
        if (out.length >= limit) out.pop();
        let h = 0;
        for (const c of clean.toLowerCase() + ans.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
        out.splice(h % (out.length + 1), 0, ans);
      }
    }
  }
  return out;
}

const HOLIDAY = /christmas|xmas|santa|jingle|sleigh|mistletoe|reindeer|holiday|navidad|noel|snowman|winter wonderland|let it snow|feliz/i;

/** Current Deezer chart for a genre (cached 6 h), minus holiday songs. */
export async function chartTrackIds(chartIds: number[]): Promise<number[]> {
  const lists = await Promise.all(
    chartIds.map((id) =>
      dz<{ data: DzTrack[] }>(`/chart/${id}/tracks?limit=100`, 21600).catch(() => ({ data: [] as DzTrack[] })),
    ),
  );
  const ids = new Set<number>();
  for (const l of lists) {
    for (const t of l.data ?? []) {
      if (t.preview && !HOLIDAY.test(t.title) && !HOLIDAY.test(t.album?.title ?? "")) ids.add(t.id);
    }
  }
  return [...ids];
}

/** Full track info (cached a day). Preview URL is excluded; it is signed and expires. */
export async function getTrack(id: number): Promise<Track> {
  return toTrack(await dz<DzTrack>(`/track/${id}`, 86400));
}

/** Fresh, signed preview URL (expires after ~15 minutes). */
export async function getPreviewUrl(id: number): Promise<string> {
  const t = await dz<DzTrack>(`/track/${id}`, false);
  if (!t.preview) throw new Error("No preview available");
  return t.preview;
}

/** Resolve a pool entry like "Artist — Title" to a Deezer track id. */
export async function resolveEntry(entry: string): Promise<number | null> {
  const [artist, title] = entry.split(" — ").map((s) => s.trim());
  const plain = `${artist} ${title}`.replace(/[^\p{L}\p{N}\s'&$]/gu, " ");
  const queries = [`artist:"${artist}" track:"${title}"`, plain];
  const a = norm(artist);
  const ti = norm(title);
  const loose: DzTrack[] = [];
  for (const q of queries) {
    const data = await dz<{ data: DzTrack[] }>(
      `/search/track?q=${encodeURIComponent(q)}&limit=15`,
      604800,
    );
    const cands = (data.data ?? []).filter((t) => t.preview);
    loose.push(...cands);
    const best =
      cands.find((t) => norm(t.artist.name) === a && norm(t.title) === ti) ??
      cands.find((t) => norm(t.artist.name).includes(a) && norm(t.title).startsWith(ti));
    if (best) return best.id;
  }
  // Last resort: any song by the same artist, so the daily still works.
  return loose.find((t) => norm(t.artist.name).includes(a))?.id ?? null;
}

/**
 * Normalise a title/artist for comparison. Drops anything in brackets, " - Remastered"-style
 * suffixes and "feat." credits, so "Prayer in C (Robin Schulz Radio Edit)" equals "Prayer in C".
 */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s*[\(\[][^\)\]]*[\)\]]/g, "")
    .replace(/\s+-\s+.*$/g, "")
    .replace(/\s+(feat|ft)\.?\s.*$/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}
