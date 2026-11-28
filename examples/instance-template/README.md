# Your event (instance template)

Copy this folder next to the software, then follow [Your event vs the software](../../docs/instances.md) to wire it up.

1. Edit `tournament.config.ts` with your event's name, teams, players and schedule.
2. Copy `.dev.vars.example` to `.dev.vars` and fill it in.
3. Update the paths in `software.ts`, `package.json` and `wrangler.jsonc`.
4. Run `pnpm dev` to try it, `pnpm test` to check your config and `pnpm run deploy` to publish it.
