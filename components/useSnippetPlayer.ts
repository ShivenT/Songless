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

  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0); // seconds into the current playback
  const [duration, setDuration] = useState(30);
  const [reloadKey, setReloadKey] = useState(0);

  const getCtx = () => {
    if (!ctxRef.current) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctxRef.current = new Ctx();
    }
    return ctxRef.current;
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

  useEffect(() => () => { stop(); ctxRef.current?.close(); }, [stop]);

  const play = useCallback(async (seconds: number) => {
    const buf = bufRef.current;
    if (!buf) return;
    stop();
    const ctx = getCtx();
    if (ctx.state === "suspended") await ctx.resume();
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
