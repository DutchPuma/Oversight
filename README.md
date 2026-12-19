# Deck

Deck is a spatial workspace for the projects on your machine. Projects sit as objects in a room. Select one and it comes forward, with a Quick Look so you can hear a master, spin a model, or try a game without hunting through Downloads.

## What you can do

- Move through a room of project objects
- Add a folder, an external drive, or a network share
- Keep projects visible when a drive or network share is disconnected
- See projects changed today or this week at the front of the room
- Get a suggested home for a loose file, then confirm it. Deck records the link and leaves the file where it is
- Open Quick Look, then use **Show in Finder** to jump to the real folder
- Read and edit why a project sits where it does
- Mark a project active, prototype, paused, or archive

## Open the Mac app

On a Mac, open `macos/Deck.app`, or double-click `Open Deck.command`.

The first launch installs dependencies if needed, starts Deck on this computer, and opens it in the browser. Because it runs on the Mac, Deck can see local folders, mounted drives, and network shares. Node.js is required.

Keep `Deck.app` inside this folder. If you move the app, set `DECK_HOME` to this folder before opening it.

## Run locally

```bash
npm install
npm run dev -- -H 127.0.0.1 -p 4317
```

Open the local URL from the dev server. Until you add a location, Deck shows a sample room.

Use **Locations** to add:
- a folder on this computer
- an external SSD or other mounted drive
- a network share that is already mounted, or an address such as `smb://server/share` after that share is mounted

When Deck runs on the computer that holds the files, you can enter the path. In a hosted browser, choose the folder with the browser picker. Chrome supports that picker. On a Mac, Deck also looks in `~/Downloads` and `~/Documents` when those folders exist. You can point it at other folders with `WORKSPACE_ROOTS`, using the platform path separator.

If a saved drive or share is missing, Deck keeps the last scan in the room and marks those projects as not connected. Reconnect the drive and the live files come back.

Secret-looking files such as `.env` and key files are skipped.

## Notes

Project notes, remembered scans, and confirmed loose-file homes are stored in Postgres when `DATABASE_URL` is set. Local development uses a PGlite database in `.pglite/`. Confirming a loose file never moves it.
