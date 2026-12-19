# Deck

Deck is a spatial workspace for the projects on your machine. Projects sit as objects in a room. Select one and it comes forward, with a Quick Look so you can hear a master, spin a model, or try a game without hunting through Downloads.

## What you can do

- Move through a room of project objects
- Add a folder, an external drive, or a network share
- Filter games, music, 3D, video, tools, and loose files
- Open Quick Look for an instant preview
- Read and edit why a project sits where it does
- Mark a project active, prototype, paused, or archive

## Run locally

```bash
npm install
npm run dev
```

Open the local URL from the dev server. Until you add a location, Deck shows a sample room.

Use **Locations** to add:
- a folder on this computer
- an external SSD or other mounted drive
- a network share that is already mounted, or an address such as `smb://server/share` after that share is mounted

When Deck runs on the computer that holds the files, you can enter the path. In a hosted browser, choose the folder with the browser picker. Chrome supports that picker. On a Mac, Deck also looks in `~/Downloads` and `~/Documents` when those folders exist. You can point it at other folders with `WORKSPACE_ROOTS`, using the platform path separator.

Secret-looking files such as `.env` and key files are skipped.

## Notes

Project notes are stored in Postgres when `DATABASE_URL` is set. Local development uses a PGlite database in `.pglite/`.
