# Songlet: a Songless-style song guessing game

Hear 0.1 s of a song and name it. Each wrong guess or skip unlocks more: **0.1 s → 0.5 s → 2 s → 7 s → 16 s**.
Five categories (Top Hits, Pop, Rock, Hip Hop, EDM), a **Daily** puzzle per category (new at midnight UTC)
and an **Unlimited** mode.

Music comes from Deezer's free public API (search + 30-second previews). You don't need an API key or an account.

## Deploy to Vercel
1. Push this folder to a GitHub repo.
2. On vercel.com: **Add New → Project**, import the repo, then click **Deploy**. Vercel detects Next.js on its own, and you don't need any environment variables.

Or from a terminal: `npm i -g vercel && vercel`.

## Run locally
```
npm install
npm run dev     # http://localhost:3000
```

## Customise
- **Name**: `lib/config.ts`
- **Songs**: `lib/songs.ts` has one list per category in `"Artist — Title"` form. Add or remove lines freely.
  Each entry is matched on Deezer at runtime. If an entry can't be found, the daily skips forward to the next one.
- **Snippet lengths**: `DURATIONS` in `lib/daily.ts`
- **Colours / layout**: `app/globals.css`

## How it works
- `GET /api/round`: picks today's song (a fixed shuffle per category, so songs don't repeat until the list cycles) or a random one for Unlimited.
- `GET /api/search?q=`: autocomplete as you type.
- `GET /api/check`: compares your guess with the answer. Green means the right song (matched by title and artist, so remasters and alternate releases count). Yellow means the right artist.
- `GET /api/audio?id=`: streams the preview through your own domain. The browser decodes it with the Web Audio API, so a 0.1 s snippet lasts exactly 0.1 s.
- Progress, streaks and stats are stored in the browser (localStorage).
