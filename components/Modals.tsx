"use client";
import { useEffect } from "react";
import { DURATIONS, MAX_GUESSES } from "@/lib/daily";
import { APP_NAME } from "@/lib/config";
import * as I from "./icons";

export type Stats = {
  played: number; won: number; streak: number; maxStreak: number;
  dist: number[]; lastDay: number; lastWonDay: number;
};
export const emptyStats = (): Stats => ({
  played: 0, won: 0, streak: 0, maxStreak: 0, dist: Array(MAX_GUESSES + 1).fill(0), lastDay: 0, lastWonDay: 0,
});

function Modal({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <button className="close" aria-label="Close" onClick={onClose}><I.Close /></button>
        {children}
      </div>
    </div>
  );
}

export function HelpModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal onClose={onClose}>
      <h2>How to Play</h2>
      <p className="lead">Listen to a snippet. Guess the song wrong answers unlock more.</p>
      <div className="card">
        <div className="demo-bar">
          <div style={{ flex: "12 0 0", background: "var(--green)" }} />
          <div style={{ flex: "24 0 0", background: "#8d9194" }} />
          <div style={{ flex: "48 0 0" }} />
          <div style={{ flex: "96 0 0" }} />
          <div style={{ flex: "130 0 0" }} />
        </div>
        <div className="legend">
          <span className="play" style={{ width: 36, height: 36, flex: "none" }}><I.Play size={16} /></span>
          Play the current snippet
        </div>
        <div className="legend"><span className="next">Skip</span> Skip to next snippet</div>
        <hr />
        <div className="legend"><span className="sw" style={{ background: "var(--red)" }} /> Wrong artist &amp; song</div>
        <div className="legend"><span className="sw" style={{ background: "var(--yellow)" }} /> Right artist, wrong song</div>
        <div className="legend"><span className="sw" style={{ background: "var(--green)" }} /> Got it!</div>
      </div>
      <div className="foot">Snippets: {DURATIONS.map((d) => `${d}s`).join(" → ")}. New daily song at midnight UTC.</div>
    </Modal>
  );
}

export function StatsModal({
  genreLabel, stats, unlimited, highlight, onClose,
}: {
  genreLabel: string; stats: Stats; unlimited: { played: number; won: number }; highlight: number; onClose: () => void;
}) {
  const max = Math.max(1, ...stats.dist);
  const labels = [...DURATIONS.map((d) => `${d}s`), "✕"];
  return (
    <Modal onClose={onClose}>
      <h2 style={{ fontSize: 28 }}>Stats · {genreLabel}</h2>
      <div className="sub" style={{ marginTop: 4 }}>Daily</div>
      <div className="stats-grid">
        <div className="stat"><b>{stats.played}</b><span>Played</span></div>
        <div className="stat"><b>{stats.played ? Math.round((stats.won / stats.played) * 100) : 0}</b><span>Win %</span></div>
        <div className="stat"><b>{stats.streak}</b><span>Streak</span></div>
        <div className="stat"><b>{stats.maxStreak}</b><span>Best</span></div>
      </div>
      <div className="dist">
        {stats.dist.map((n, i) => (
          <div className="dist-row" key={i}>
            <span className="lbl">{labels[i]}</span>
            <span className={`bar-f ${i === highlight ? "hl" : ""}`} style={{ width: `${Math.max(8, (n / max) * 100)}%` }}>{n}</span>
          </div>
        ))}
      </div>
      <div className="sub">Unlimited</div>
      <div className="stats-grid" style={{ gridTemplateColumns: "repeat(2, 1fr)", marginBottom: 0 }}>
        <div className="stat"><b>{unlimited.played}</b><span>Played</span></div>
        <div className="stat"><b>{unlimited.played ? Math.round((unlimited.won / unlimited.played) * 100) : 0}</b><span>Win %</span></div>
      </div>
    </Modal>
  );
}

export function Drawer({
  mode, onMode, onHelp, onStats, onClose,
}: {
  mode: "daily" | "unlimited"; onMode: (m: "daily" | "unlimited") => void;
  onHelp: () => void; onStats: () => void; onClose: () => void;
}) {
  return (
    <>
      <div className="drawer-overlay" onClick={onClose} />
      <aside className="drawer">
        <h3>{APP_NAME}</h3>
        <button className={`item ${mode === "daily" ? "active" : ""}`} onClick={() => onMode("daily")}><I.Calendar size={20} /> Daily</button>
        <button className={`item ${mode === "unlimited" ? "active" : ""}`} onClick={() => onMode("unlimited")}><I.Infinity size={20} /> Unlimited</button>
        <div className="sep" />
        <button className="item" onClick={onStats}><I.Chart size={20} /> Stats</button>
        <button className="item" onClick={onHelp}><I.Help size={20} /> How to play</button>
      </aside>
    </>
  );
}
