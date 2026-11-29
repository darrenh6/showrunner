# Showrunner

showrunner is a single-tenant realtime event app that runs on one Cloudflare Worker. Each event is a Durable Object (one per slug) that holds authoritative state in SQLite-backed storage and fans out updates to connected clients over hibernating WebSockets. Its purpose is to run the live side of a tournament or any group event. It counts down to the start, opens a check-in lobby where each player locks in under their team, then switches to a live schedule with standings.

The entire app is a single Cloudflare Worker.
The site is served under a path such as `/live`.

This repository holds the software. Your event (teams, players, secrets) lives in a separate instance folder that you create from a template.

## Try the sample event

You need Node 20 or newer and pnpm.

1. Install the dependencies.

   ```bash
   pnpm install
   ```

2. Copy the example settings.

   ```bash
   cp apps/worker/.dev.vars.example apps/worker/.dev.vars
   ```

3. Open `apps/worker/.dev.vars` and uncomment `SITE_GATE=off` so the password page is skipped locally.

4. Start the site.

   ```bash
   pnpm dev
   ```

5. Open http://localhost:5173/live/. You'll see the countdown for Sample Tournament, with Teams A, B and C.

6. Open http://localhost:5173/live/admin and enter `dev-admin-key`. Use the phase buttons to move between countdown, check-in, schedule and done.

## How to host your own event

1. Copy `examples/instance-template` to a folder next to this one.
2. Follow [Your event vs the software](docs/instances.md) to point it at this repository.
3. Fill in `tournament.config.ts` with your teams, players and schedule.
4. Run `pnpm dev` from your instance folder.
5. Run `pnpm run deploy` when you're ready to go live.

## How to navigate

| Folder | Contents |
|---|---|
| `apps/worker` | The server (password gate, Discord sign-in, live rooms) |
| `apps/web` | Frontend (countdown, check-in, schedule, admin) |
| `packages/core` | Config format, scoring, schedule and lineup rules |
| `examples/sample-event` | The made-up event used above |
| `examples/instance-template` | The starting point for your own instance |
| `docs` | Guides below |

## Guides

1. [Your event vs the software](docs/instances.md): create an instance and see how it loads.
2. [Editing the tournament](docs/editing-the-tournament.md): set up teams, lineups and the schedule, then run the event.
3. [Site password and the /live address](docs/site-password-and-path.md)
4. [Discord setup](docs/discord-setup.md)
5. [Deploying](docs/deploying.md)
6. [Removing it](docs/removing.md)

## Quick fix lookup

| To edit | Go to | Redeploy needed? |
|---|---|---|
| Players, schedule, names, points, dates, lineups, the Discord switch | `/live/admin` | No |
| The starting config, admin Discord IDs | `tournament.config.ts` in your instance | Yes |
| Passwords, Discord credentials | `pnpm run secret NAME` in your instance | No |
| Look and behavior | `apps/web/src`, `apps/worker/src`, `packages/core/src` | Yes |
