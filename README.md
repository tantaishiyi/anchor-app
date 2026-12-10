# Anchor (code excerpt)

Anchor is a single-user Windows desktop app that I use every day for Japanese (JLPT) study and for planning my day: spaced-repetition word and kanji drills, timed exam practice, sentence cards with speech, and an AI layer for generating and checking study material.

This repository is an **excerpt** of the private codebase. It contains the Tauri/Rust core, the AI layer, the database layer, several study modules and their tests. Personal data, study content built from copyrighted exam material, and private modules are left out, so **the app does not build from this repository**. The tests below do run.

I designed and built the app with an AI coding assistant (Claude Code). I set the requirements, reviewed the changes and have used it daily since mid-2026. Code comments are in Chinese.

**Stack:** Tauri 2 (Rust) · React 18 · TypeScript · Vite · Tailwind · SQLite (tauri-plugin-sql)

## Where to look

| Topic | Files | What it shows |
|---|---|---|
| AI calls that fail safely | `src/lib/ai.ts`, `src-tauri/src/ai.rs` | Every call has a timeout, returns a structured `{code, message}` error (401/402 are treated as final), and is logged to an `ai_calls` table. A truncated JSON answer is retried with 1.5× the token budget, capped at a ceiling shared with the Rust side. |
| Two AI backends | `src-tauri/src/ai.rs` | DeepSeek over HTTP, plus a headless Claude CLI channel (single turn, no tools, killed on timeout). It checks the exit code, `is_error` and `api_error_status`, because the CLI can wrap a 401 in a "success" result. |
| Crash-safe SQLite startup | `src-tauri/src/lib.rs` | Rotated backups and a `quick_check` self-heal at startup. Only `SQLITE_NOTADB` / `SQLITE_CORRUPT` count as corruption; a damaged file is quarantined, not overwritten; and a much older backup is not restored silently. |
| Migrations | `src-tauri/migrations/`, `lib.rs` | Append-only DDL migrations. Version numbers are never reused, because the plugin only runs versions newer than the database's current one. |
| Database handle | `src/lib/db/core.ts` | Single-flight loading: concurrent callers share one in-flight promise, which is cleared on failure so the next call can retry. |
| Spaced repetition and drills | `src/lib/srsLane.ts`, `src/lib/db/srs.ts`, `src/components/anchor/*Drill.tsx` | Review intervals kept in one place; parameterised SQL. |
| Tests | `tests/` | TypeScript modules are transpiled and run in a Node `vm` sandbox with mocked Tauri APIs; SQL runs against in-memory SQLite. Plain `node --test`, no framework. Includes a round-trip test of the Myers diff in `textDiff.ts`. |

## Run the tests

```bash
npm install
npm test          # 20 tests
```

`tests/ai_backend.rs` (Rust tests for the AI gateway) needs the full crate and is included for reading only.

## Layout

```
src-tauri/src/      Rust: app setup, AI gateway, timers, tray, activity tracking
src-tauri/migrations/  SQL schema (excerpt)
src/lib/            TypeScript logic: AI client, DB layer, SRS, drills, text diff
src/components/     a few study UI components
tests/              Node tests for the modules above
```
