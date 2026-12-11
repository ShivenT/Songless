"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GENRES, type Genre } from "@/lib/songs";
import { DURATIONS, MAX_GUESSES, msUntilNextDay } from "@/lib/daily";
import { APP_NAME } from "@/lib/config";
import { useSnippetPlayer } from "./useSnippetPlayer";
import { HelpModal, StatsModal, Drawer, type Stats, emptyStats } from "./Modals";
import * as I from "./icons";

type Mode = "daily" | "unlimited";
type GuessKind = "skip" | "wrong" | "artist" | "correct";
type Guess = { kind: GuessKind; title?: string; artist?: string };
type Status = "playing" | "won" | "lost";
type Round = { id: number; day?: number; key?: string; genre: Genre; mode: Mode };
type Saved = { id: number; round?: Round; guesses: Guess[]; status: Status };
type Track = { id: number; title: string; artist: string; cover: string; coverSmall: string };

// Pixel widths measured from the original bar (704 px wide, 2 px gaps): keeps the same look.
const SEG_WEIGHTS = [7, 18, 57, 215, 399];
const BOUNDS = [0, ...DURATIONS];

const fmtSecs = (s: number) => `${s} second${s === 1 ? "" : "s"}`;
const ls = {
  get<T>(k: string, fallback: T): T {
    try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
  },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const dailyKey = (g: Genre, day: number) => `sl:daily:${g}:${day}`;
const statsKey = (g: Genre) => `sl:stats:${g}`;
const ustatsKey = (g: Genre) => `sl:ustats:${g}`;
const unlimitedKey = (g: Genre) => `sl:unlimited:${g}`;
const saveKey = (r: Round) => (r.mode === "daily" ? dailyKey(r.genre, r.day!) : unlimitedKey(r.genre));

export default function Game() {
  const [mode, setMode] = useState<Mode>("daily");
  const [genre, setGenre] = useState<Genre>("top");
  const [round, setRound] = useState<Round | null>(null);
  const [roundError, setRoundError] = useState(false);
  const [guesses, setGuesses] = useState<Guess[]>([]);
  const [status, setStatus] = useState<Status>("playing");
  const [answer, setAnswer] = useState<Track | null>(null);
  const [modal, setModal] = useState<"help" | "stats" | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [checking, setChecking] = useState(false);

  const player = useSnippetPlayer(round?.id ?? null);

  // ----- restore preferences -----
  useEffect(() => {
    const p = ls.get<{ mode?: Mode; genre?: Genre }>("sl:prefs", {});
    const urlMode = new URLSearchParams(location.search).get("mode");
    if (urlMode === "unlimited" || urlMode === "daily") setMode(urlMode);
    else if (p.mode) setMode(p.mode);
    if (p.genre && GENRES.some((g) => g.id === p.genre)) setGenre(p.genre);
    if (!ls.get("sl:seenHelp", false)) { setModal("help"); ls.set("sl:seenHelp", true); }
    setHydrated(true);
  }, []);
  useEffect(() => { if (hydrated) ls.set("sl:prefs", { mode, genre }); }, [mode, genre, hydrated]);

  // ----- load a round -----
  // Every category and mode has its own save slot in localStorage, so switching tabs
  // or closing the browser never loses a round in progress.
  const reqRef = useRef(0);
  const loadRound = useCallback(async (m: Mode, g: Genre, opts: { fresh?: boolean } = {}) => {
    const req = ++reqRef.current;
    setRound(null); setRoundError(false); setGuesses([]); setStatus("playing"); setAnswer(null);

    // Unlimited: resume the last round for this category unless asked for a new song.
    if (m === "unlimited" && !opts.fresh) {
      const saved = ls.get<Saved | null>(unlimitedKey(g), null);
      if (saved?.round) {
        setGuesses(saved.guesses); setStatus(saved.status); setRound(saved.round);
        return;
      }
    }
    try {
      const seenIdx = ls.get<Record<string, string[]>>("sl:seen2", {})[g] ?? [];
      const qs = m === "daily" ? `mode=daily` : `mode=unlimited&seen=${seenIdx.join(",")}`;
      const res = await fetch(`/api/round?genre=${g}&${qs}`);
      if (!res.ok) throw new Error();
      const r: Round = { ...(await res.json()), genre: g, mode: m };
      if (req !== reqRef.current) return; // user already switched to another tab
      if (m === "daily" && r.day) {
        const saved = ls.get<Saved | null>(dailyKey(g, r.day), null);
        if (saved && saved.id === r.id) { setGuesses(saved.guesses); setStatus(saved.status); }
      }
      if (m === "unlimited" && r.key) {
        const all = ls.get<Record<string, string[]>>("sl:seen2", {});
        all[g] = [...(all[g] ?? []), r.key, `c${r.id}`].slice(-120);
        ls.set("sl:seen2", all);
      }
      setRound(r);
    } catch {
      if (req === reqRef.current) setRoundError(true);
    }
  }, []);

  useEffect(() => { if (hydrated) loadRound(mode, genre); }, [mode, genre, hydrated, loadRound]);

  // ----- save progress (keyed by the round itself, never by the tab currently selected) -----
  useEffect(() => {
    if (!round || (round.mode === "daily" && !round.day)) return;
    ls.set(saveKey(round), { id: round.id, round, guesses, status } satisfies Saved);
  }, [guesses, status, round]);

  // ----- reveal the answer once the round ends -----
  useEffect(() => {
    if (status === "playing" || !round) return;
    player.stop();
    fetch(`/api/track?id=${round.id}`).then((r) => r.json()).then(setAnswer).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, round]);

  const finish = (final: Status, all: Guess[]) => {
    setStatus(final);
    if (!round) return;
    const genre = round.genre;
    if (round.mode === "daily" && round.day) {
      const st = ls.get<Stats>(statsKey(genre), emptyStats());
      if (st.lastDay === round.day) return; // already counted
      st.played += 1;
      if (final === "won") {
        st.won += 1;
        st.dist[all.length - 1] += 1;
        st.streak = st.lastWonDay === round.day - 1 ? st.streak + 1 : 1;
        st.maxStreak = Math.max(st.maxStreak, st.streak);
        st.lastWonDay = round.day;
      } else {
        st.dist[MAX_GUESSES] += 1;
        st.streak = 0;
      }
      st.lastDay = round.day;
      ls.set(statsKey(genre), st);
    } else {
      const u = ls.get(ustatsKey(genre), { played: 0, won: 0 });
      u.played += 1; if (final === "won") u.won += 1;
      ls.set(ustatsKey(genre), u);
    }
  };

  const addGuess = (g: Guess) => {
    const all = [...guesses, g];
    setGuesses(all);
    player.stop();
    if (g.kind === "correct") finish("won", all);
    else if (all.length >= MAX_GUESSES) finish("lost", all);
  };

  const submit = async (t: Track) => {
    if (!round || checking || status !== "playing") return;
    setChecking(true);
    try {
      const r = await fetch(`/api/check?answer=${round.id}&guess=${t.id}`).then((r) => r.json());
      const kind: GuessKind = r.result === "correct" ? "correct" : r.result === "artist" ? "artist" : "wrong";
      addGuess({ kind, title: t.title, artist: t.artist });
    } catch {
      flash("Couldn't check that guess, try again");
    } finally {
      setChecking(false);
    }
  };

  const flash = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 1800); };

  const attempt = Math.min(guesses.length, MAX_GUESSES - 1);
  const unlocked = DURATIONS[attempt];

  const share = async () => {
    const squares = Array.from({ length: MAX_GUESSES }, (_, i) => {
      const g = guesses[i];
      if (!g) return "⬜";
      return g.kind === "correct" ? "🟩" : g.kind === "artist" ? "🟨" : g.kind === "wrong" ? "🟥" : "⬛";
    }).join("");
    const label = GENRES.find((g) => g.id === genre)!.label;
    const head = mode === "daily" ? `${APP_NAME} ${label} #${round?.day}` : `${APP_NAME} Unlimited · ${label}`;
    const time = status === "won" ? ` (${fmtSecs(DURATIONS[guesses.length - 1])})` : "";
    const text = `${head}${time}\n${squares}\n${location.origin}`;
    try {
      if (navigator.share && /Mobi/i.test(navigator.userAgent)) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); flash("Copied to clipboard"); }
    } catch {}
  };

  const switchMode = (m: Mode) => { setDrawer(false); if (m !== mode) setMode(m); };
  const genreLabel = GENRES.find((g) => g.id === genre)!.label;

  return (
    <>
      <header className="header">
        <div className="hdr-left">
          <button className="icon-btn ghost" aria-label="Menu" onClick={() => setDrawer(true)}><I.Menu /></button>
        </div>
        <h1 className="title">{APP_NAME}</h1>
        <div className="hdr-right">
          <button className="icon-btn" aria-label="How to play" onClick={() => setModal("help")}><I.Help /></button>
          <button className={`icon-btn ${mode === "daily" ? "active" : ""}`} aria-label="Daily" title="Daily" onClick={() => switchMode("daily")}><I.Calendar /></button>
          <button className={`icon-btn ${mode === "unlimited" ? "active" : ""}`} aria-label="Unlimited" title="Unlimited" onClick={() => switchMode("unlimited")}><I.Infinity /></button>
          <button className="icon-btn hide-sm" aria-label="Stats" title="Stats" onClick={() => setModal("stats")}><I.User /></button>
        </div>
      </header>

      <nav className="tabs">
        <div className="tabs-inner">
          {GENRES.map((g) => (
            <button key={g.id} className={`tab ${g.id === genre ? "active" : ""}`} onClick={() => setGenre(g.id)}>{g.label}</button>
          ))}
        </div>
      </nav>
      <div className="caption">
        {mode === "daily" ? (round?.day ? `Daily #${round.day}` : "Daily") : "Unlimited"}
      </div>

      <main className="main">
        <div className="rows">
          {Array.from({ length: MAX_GUESSES }, (_, i) => {
            const g = guesses[i];
            const current = status === "playing" && i === guesses.length;
            if (!g) return <div key={i} className={`row ${current ? "current" : ""}`} />;
            return (
              <div key={i} className={`row ${g.kind}`}>
                <span className="sq" />
                <span className="txt">
                  {g.kind === "skip" ? "Skipped" : <>{g.title} <span className="artist">– {g.artist}</span></>}
                </span>
              </div>
            );
          })}
        </div>

        {roundError ? (
          <div className="error">
            Couldn&apos;t load a song.
            <div><button className="btn" onClick={() => loadRound(mode, genre)}>Try again</button></div>
          </div>
        ) : status === "playing" ? (
          <>
            <SnippetBar unlockedIdx={attempt} position={player.playing || player.position > 0 ? player.position : -1} />

            <div className="play-row">
              <button
                className="play"
                aria-label={player.playing ? "Stop" : "Play"}
                disabled={player.status !== "ready"}
                onClick={() => (player.playing ? player.stop() : player.play(unlocked))}
              >
                {player.status === "loading" || !round ? <span className="spinner" /> : player.playing ? <I.Stop /> : <I.Play />}
              </button>
            </div>
            {player.status === "error" && (
              <div className="error" style={{ marginTop: 12 }}>
                Audio didn&apos;t load. <button className="btn" onClick={player.retry}>Retry</button>
              </div>
            )}

            <div className="search-row">
              <SearchBox answerId={round?.id} disabled={!round || checking} onPick={submit} />
              <button className="skip-btn" disabled={!round || checking} onClick={() => addGuess({ kind: "skip" })}>
                {guesses.length === MAX_GUESSES - 1 ? "Give up" : "Skip"}
              </button>
            </div>
          </>
        ) : (
          <Result
            status={status}
            guesses={guesses}
            answer={answer}
            player={player}
            mode={mode}
            onShare={share}
            onNext={() => loadRound(mode, genre, { fresh: true })}
            onUnlimited={() => switchMode("unlimited")}
          />
        )}
      </main>

      {modal === "help" && <HelpModal onClose={() => setModal(null)} />}
      {modal === "stats" && (
        <StatsModal
          genreLabel={genreLabel}
          stats={ls.get<Stats>(statsKey(genre), emptyStats())}
          unlimited={ls.get(ustatsKey(genre), { played: 0, won: 0 })}
          highlight={mode === "daily" && status === "won" ? guesses.length - 1 : -1}
          onClose={() => setModal(null)}
        />
      )}
      {drawer && (
        <Drawer
          mode={mode}
          onMode={switchMode}
          onHelp={() => { setDrawer(false); setModal("help"); }}
          onStats={() => { setDrawer(false); setModal("stats"); }}
          onClose={() => setDrawer(false)}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}

/* ---------------- snippet bar ---------------- */
function SnippetBar({ unlockedIdx, position }: { unlockedIdx: number; position: number }) {
  const total = SEG_WEIGHTS.reduce((a, b) => a + b, 0);
  // marker sits at the right edge of the last unlocked segment
  const edge = SEG_WEIGHTS.slice(0, unlockedIdx + 1).reduce((a, b) => a + b, 0);
  const gaps = SEG_WEIGHTS.length - 1;
  const wrapRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const [dims, setDims] = useState({ w: 704, lw: 100, vw: 1470 });
  useEffect(() => {
    const measure = () => setDims({ w: wrapRef.current?.offsetWidth ?? 704, lw: labelRef.current?.offsetWidth ?? 100, vw: window.innerWidth });
    measure();
    const ro = new ResizeObserver(measure);
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [unlockedIdx]);
  const x = (dims.w - gaps * 2) * (edge / total) + unlockedIdx * 2;
  // Centre the label over the marker, but keep it on screen on narrow phones.
  const overhang = Math.min(48, Math.max(0, (dims.vw - dims.w) / 2 - 4));
  const labelLeft = Math.min(Math.max(x - dims.lw / 2, -overhang), dims.w - dims.lw + overhang);
  return (
    <div className="bar-wrap" ref={wrapRef}>
      <span ref={labelRef} className="marker-label" style={{ left: labelLeft }}>{fmtSecs(DURATIONS[unlockedIdx])}</span>
      <span className="marker-tri" style={{ left: x }} />
      <div className="bar">
        {SEG_WEIGHTS.map((w, i) => {
          const a = BOUNDS[i], b = BOUNDS[i + 1];
          const fill = position < 0 ? 0 : Math.max(0, Math.min(1, (position - a) / (b - a)));
          return (
            <div key={i} className={`seg ${i <= unlockedIdx ? "unlocked" : ""}`} style={{ flex: `${w} 0 0` }}>
              <div className="fill" style={{ width: `${fill * 100}%` }} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- search ---------------- */
function SearchBox({ answerId, disabled, onPick }: { answerId?: number; disabled: boolean; onPick: (t: Track) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Track[]>([]);
  const [open, setOpen] = useState(false);
  const [hl, setHl] = useState(0);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const reqRef = useRef(0);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults([]); setLoading(false); return; }
    setLoading(true);
    const id = ++reqRef.current;
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(term)}${answerId ? `&a=${answerId}` : ""}`).then((r) => r.json());
        if (id === reqRef.current) { setResults(r.results ?? []); setHl(0); }
      } catch {} finally { if (id === reqRef.current) setLoading(false); }
    }, 220);
    return () => clearTimeout(t);
  }, [q, answerId]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const pick = (t: Track) => { onPick(t); setQ(""); setResults([]); setOpen(false); };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setHl((h) => Math.min(h + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHl((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter" && results[hl]) { e.preventDefault(); pick(results[hl]); }
    else if (e.key === "Escape") setOpen(false);
  };

  const showDrop = open && q.trim().length >= 2;
  return (
    <div className="search" ref={boxRef}>
      <span className="search-icon"><I.Search /></span>
      <input
        value={q}
        disabled={disabled}
        placeholder="Search a song"
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKey}
        autoComplete="off"
        spellCheck={false}
      />
      {showDrop && (
        <div className="dropdown" role="listbox">
          {results.length === 0 ? (
            <div className="opt-empty">{loading ? "Searching…" : "No songs found"}</div>
          ) : (
            results.map((t, i) => (
              <button key={t.id} className={`opt ${i === hl ? "hl" : ""}`} onMouseEnter={() => setHl(i)} onClick={() => pick(t)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={t.coverSmall} alt="" />
                <span className="meta">
                  <div className="t">{t.title}</div>
                  <div className="a">{t.artist}</div>
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- result ---------------- */
function Result({
  status, guesses, answer, player, mode, onShare, onNext, onUnlimited,
}: {
  status: Status; guesses: Guess[]; answer: Track | null; player: ReturnType<typeof useSnippetPlayer>;
  mode: Mode; onShare: () => void; onNext: () => void; onUnlimited: () => void;
}) {
  const [left, setLeft] = useState(msUntilNextDay());
  useEffect(() => { const t = setInterval(() => setLeft(msUntilNextDay()), 1000); return () => clearInterval(t); }, []);
  const hms = useMemo(() => {
    const s = Math.floor(left / 1000);
    return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, "0")).join(":");
  }, [left]);

  const squares = Array.from({ length: MAX_GUESSES }, (_, i) => {
    const g = guesses[i];
    if (!g) return "⬜";
    return g.kind === "correct" ? "🟩" : g.kind === "artist" ? "🟨" : g.kind === "wrong" ? "🟥" : "⬛";
  }).join("");

  return (
    <div className="result">
      <div className="result-left">
        <div className="result-cover-wrap">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {answer?.cover ? <img className="result-cover" src={answer.cover} alt="" /> : <div className="result-cover" />}
          <button
            className="play result-play"
            aria-label={player.playing ? "Stop" : "Play full preview"}
            disabled={player.status !== "ready"}
            onClick={() => (player.playing ? player.stop() : player.play(player.duration))}
          >
            {player.playing ? <I.Stop size={18} /> : <I.Play size={18} />}
          </button>
        </div>
        <div className="mini-progress"><div style={{ width: `${(player.position / player.duration) * 100}%` }} /></div>
      </div>

      <div className="result-right">
        <div className="result-title">{answer?.title ?? "…"}</div>
        <div className="result-artist">{answer?.artist ?? ""}</div>
        <div className="result-msg">
          {status === "won" ? `You got it in ${fmtSecs(DURATIONS[guesses.length - 1])}!` : "Better luck next time"}
        </div>
        <div className="emoji">{squares}</div>
        <div className="result-actions">
          <button className="btn" onClick={onShare}>Share</button>
          {mode === "unlimited" ? (
            <button className="btn primary" onClick={onNext}>Next song</button>
          ) : (
            <button className="btn primary" onClick={onUnlimited}>Play Unlimited</button>
          )}
        </div>
        {mode === "daily" && <div className="next-in">Next song in <b>{hms}</b></div>}
      </div>
    </div>
  );
}
