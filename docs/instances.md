# Your event vs the software

showrunner sits in its own folder. Your instance is a small folder holding event's teams and players, secrets, and deploy settings.

```
your-folder/
  showrunner/     the software (this repository)
  my-event/        your instance
```

## Create your instance

1. Copy `examples/instance-template` to `your-projects/my-event`.

   ```bash
   cp -r examples/instance-template ../my-event
   ```

2. Open `my-event/software.ts` and point both lines at the software:

   ```ts
   export * from "../showrunner/packages/core/src/index";
   export { app, EventRoom, LimiterRoom, registerTournaments } from "../showrunner/apps/worker/src/app";
   ```

3. Open `my-event/package.json` and make these four replacements in every script that contains them:

   | Find | Replace with |
   |---|---|
   | `--dir ../..` | `--dir ../showrunner` |
   | `mkdir -p ../../apps/web/dist` | `mkdir -p ../showrunner/apps/web/dist` |
   | `../../examples/instance-template/` | `../../../my-event/` |
   | `--root examples/instance-template` | `--root ../my-event` |

4. Open `my-event/wrangler.jsonc` and set `assets.directory` to `../showrunner/apps/web/dist`.

5. Install the software's dependencies once.

   ```bash
   pnpm --dir ../showrunner install
   ```

6. Open `my-event/tournament.config.ts`. Set `slug` to a short lowercase name, then fill in your teams, games, players and schedule.

7. Copy the example settings and fill them in. [Site password and the /live address](site-password-and-path.md) and [Discord setup](discord-setup.md) explain each value.

   ```bash
   cp .dev.vars.example .dev.vars
   ```

8. Start it from your instance folder.

   ```bash
   pnpm dev
   ```

9. Open http://localhost:5173/live/.

`pnpm test` checks your config. `pnpm run deploy` publishes it ([Deploying](deploying.md)).

## What's in each instance

| File | Purpose |
|---|---|
| `tournament.config.ts` | Your event (name, teams, games, players, schedule, scoring, sign-in method) |
| `wrangler.jsonc` | Your Worker's name, bindings and routes |
| `.dev.vars` | Secrets for local runs |
| `software.ts` | Where the software lives |
| `src/index.ts` | Hands your event to the software |
| `package.json` | Commands `dev`, `test`, `deploy`, `secret` |

## How to load instance

`src/index.ts` is the Worker's entry point

```ts
import { app, registerTournaments } from "../software";
import event from "../tournament.config";

registerTournaments([event]);

export default app;
export { EventRoom, LimiterRoom } from "../software";
```

The software starts with an empty list of events. `registerTournaments` adds yours under its `slug`. At deploy time, wrangler bundles your files and the software into one Worker.

Your secrets reach it through the environment. Locally they come from `.dev.vars`. In production they come from `pnpm run secret NAME`, which stores them in Cloudflare. The Worker reads them from `env` on every request.

Your website reaches it through `assets.directory` in `wrangler.jsonc`, which points at `apps/web/dist` inside the software.
