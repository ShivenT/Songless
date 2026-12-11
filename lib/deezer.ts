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

export async function searchTracks(q: string, limit = 8): Promise<Track[]> {
  const data = await dz<{ data: DzTrack[] }>(
    `/search/track?q=${encodeURIComponent(q)}&limit=${limit * 2}`,
    3600,
  );
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const t of data.data ?? []) {
    if (!t.preview) continue;
    const key = norm(t.title) + "|" + norm(t.artist.name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(toTrack(t));
    if (out.length >= limit) break;
  }
  return out;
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
  const queries = [`artist:"${artist}" track:"${title}"`, `${artist} ${title}`];
  for (const q of queries) {
    const data = await dz<{ data: DzTrack[] }>(
      `/search/track?q=${encodeURIComponent(q)}&limit=15`,
      604800,
    );
    const cands = (data.data ?? []).filter((t) => t.preview);
    const a = norm(artist);
    const ti = norm(title);
    const best =
      cands.find((t) => norm(t.artist.name) === a && norm(t.title) === ti) ??
      cands.find((t) => norm(t.artist.name).includes(a) && norm(t.title).startsWith(ti)) ??
      cands.find((t) => norm(t.artist.name).includes(a));
    if (best) return best.id;
  }
  return null;
}

/** Normalise a title/artist for comparison: drops feat., remaster tags, brackets, punctuation. */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s*[\(\[][^\)\]]*(feat|ft\.|with|remaster|version|edit|mix|live|from|explicit|clean|bonus)[^\)\]]*[\)\]]/g, "")
    .replace(/\s+-\s+.*(remaster|version|edit|mix|live|mono|stereo).*$/g, "")
    .replace(/\s+(feat|ft)\.?\s.*$/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}
