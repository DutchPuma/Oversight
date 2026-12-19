# Deck

Deck is a futuristic workspace for the projects on your machine. Instead of a pile of folders, each card shows what the work is, why it lives where it does, and a Quick Look so you can hear a master, spin a model, or try a game without hunting through Downloads.

## What you can do

- Filter games, music, 3D, video, tools, and loose files
- Open Quick Look for an instant preview
- Read and edit why a project sits where it does
- Mark a project active, prototype, paused, or archive

## Run locally

```bash
npm install
npm run dev
```

Open the local URL from the dev server. On a Mac, Deck looks in `~/Downloads` and `~/Documents` when those folders exist. You can point it at other folders with `WORKSPACE_ROOTS`, using the platform path separator.

Secret-looking files such as `.env` and key files are skipped.

## Notes

Project notes are stored in Postgres when `DATABASE_URL` is set. Local development uses a PGlite database in `.pglite/`.
