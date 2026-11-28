# Site password and /live address

## Set the password

1. Set the password and a session secret.

   On your computer, add these to `.dev.vars` in your instance folder:

   ```
   SITE_PASSWORD=pick-a-password
   SESSION_SECRET=any-long-random-string
   ```

   For the live site:

   ```bash
   pnpm run secret SITE_PASSWORD
   pnpm run secret SESSION_SECRET
   ```

2. Open the site. You land on a password page, then move on to the page you asked for.

A cookie keeps a visitor signed in for 7 days. Changing the password signs everyone out. After 5 wrong tries, an address is blocked for 15 minutes.

With no password set, the site shows a locked message. To skip the password while developing, add `SITE_GATE=off` to `.dev.vars`.

## Serve from /live

The site answers at `/live/`. For `example.com`, that's `example.com/live/` for the schedule and `example.com/live/admin` for the admin page. Any other path on the domain gets a 404 from this Worker.

To use another path, for example `/events`:

1. Add `BASE_PATH=/events` to your Worker settings.
2. Build the website with `VITE_BASE=/events/`.

For the domain root, use `BASE_PATH=` (empty) and `VITE_BASE=/`.

Cookies are limited to the base path.

## Develop locally

From your instance folder:

```bash
pnpm dev
```

Open http://localhost:5173/live/. In this mode the password protects only the data and login pages.

To see the full behavior, build the site and run only the Worker:

```bash
pnpm run build
pnpm run dev:worker
```

Then open http://localhost:8787/live/.

## Route a domain to it

In the Cloudflare dashboard, route `example.com/live/*` to your Worker. You can also add a `routes` entry with `zone_name` set to `example.com` in `wrangler.jsonc`. Then set `PUBLIC_URL` to `https://example.com` and add the Discord redirect from [Discord setup](discord-setup.md).
