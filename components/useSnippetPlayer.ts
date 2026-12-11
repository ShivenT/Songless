"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Loads a track's 30 s preview into a Web Audio buffer and plays exact-length snippets
 * from the start (0.1 s really is 0.1 s; an <audio> element can't do that reliably).
 */
export function useSnippetPlayer(trackId: number | null) {
  const ctxRef = useRef<AudioContext | null>(null);
  const bufRef = useRef<AudioBuffer | null>(null);
  const srcRef = useRef<AudioBufferSourceNode | null>(null);
  const startRef = useRef(0);
  const limitRef = useRef(0);
  const rafRef = useRef(0);
  const silentRef = useRef<HTMLAudioElement | null>(null);

  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0); // seconds into the current playback
  const [duration, setDuration] = useState(30);
  const [reloadKey, setReloadKey] = useState(0);

  const getCtx = () => {
    if (!ctxRef.current) {
      // iOS: route Web Audio as media playback so the silent switch doesn't mute it (Safari 16.4+).
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession) { try { nav.audioSession.type = "playback"; } catch {} }
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctxRef.current = new Ctx();
    }
    return ctxRef.current;
  };

  // Must run synchronously inside a tap/click. Resumes the audio context and, for older iPhones,
  // plays a silent looping <audio> element, which switches the page to "media" audio so the
  // ringer/silent switch no longer mutes the game.
  const unlock = () => {
    const ctx = getCtx();
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    if (!silentRef.current) {
      const el = new Audio(silentWavUrl());
      el.loop = true;
      el.setAttribute("playsinline", "");
      el.volume = 0.01;
      silentRef.current = el;
    }
    silentRef.current.play().catch(() => {});
  };

  const stop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    if (srcRef.current) {
      srcRef.current.onended = null;
      try { srcRef.current.stop(); } catch {}
      srcRef.current.disconnect();
      srcRef.current = null;
    }
    setPlaying(false);
    setPosition(0);
  }, []);

  // Load (and decode) the preview whenever the track changes.
  useEffect(() => {
    stop();
    bufRef.current = null;
    if (!trackId) { setStatus("idle"); return; }
    let cancelled = false;
    setStatus("loading");
    (async () => {
      try {
        const res = await fetch(`/api/audio?id=${trackId}`);
        if (!res.ok) throw new Error("audio " + res.status);
        const data = await res.arrayBuffer();
        const buf = await getCtx().decodeAudioData(data);
        if (cancelled) return;
        bufRef.current = buf;
        setDuration(buf.duration);
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();
    return () => { cancelled = true; };
  }, [trackId, reloadKey, stop]);

  useEffect(() => {
    // Pause the silent keep-alive when the tab is hidden so it doesn't hold the phone's audio session.
    const onVis = () => { if (document.hidden) silentRef.current?.pause(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      stop(); silentRef.current?.pause(); ctxRef.current?.close();
    };
  }, [stop]);

  // Deliberately not async: on phones the sound has to be started in the same tick as the tap.
  const play = useCallback((seconds: number) => {
    const buf = bufRef.current;
    if (!buf) return;
    stop();
    unlock();
    const ctx = getCtx();
    const len = Math.min(seconds, buf.duration);
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buf;
    src.connect(gain).connect(ctx.destination);
    const t0 = ctx.currentTime + 0.02;
    // Tiny fades so very short snippets don't click.
    const fade = Math.min(0.006, len / 4);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(1, t0 + fade);
    gain.gain.setValueAtTime(1, t0 + len - fade);
    gain.gain.linearRampToValueAtTime(0, t0 + len);
    src.start(t0, 0, len);
    srcRef.current = src;
    startRef.current = t0;
    limitRef.current = len;
    setPlaying(true);
    const tick = () => {
      const p = Math.max(0, Math.min(ctx.currentTime - startRef.current, limitRef.current));
      setPosition(p);
      if (p < limitRef.current) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    src.onended = () => {
      cancelAnimationFrame(rafRef.current);
      setPosition(limitRef.current);
      setPlaying(false);
      srcRef.current = null;
    };
  }, [stop]);

  const retry = useCallback(() => setReloadKey((k) => k + 1), []);

  return { status, playing, position, duration, play, stop, retry };
}

let silentUrl: string | null = null;
/** A 0.5 s silent WAV as a blob URL (made once). */
function silentWavUrl(): string {
  if (silentUrl) return silentUrl;
  const sr = 8000, n = sr / 2, b = new DataView(new ArrayBuffer(44 + n));
  const w = (o: number, str: string) => [...str].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); b.setUint32(4, 36 + n, true); w(8, "WAVEfmt "); b.setUint32(16, 16, true);
  b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, sr, true); b.setUint32(28, sr, true);
  b.setUint16(32, 1, true); b.setUint16(34, 8, true); w(36, "data"); b.setUint32(40, n, true);
  for (let i = 0; i < n; i++) b.setUint8(44 + i, 128); // 8-bit silence
  silentUrl = URL.createObjectURL(new Blob([b.buffer], { type: "audio/wav" }));
  return silentUrl;
}
