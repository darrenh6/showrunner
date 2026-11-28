# Deploying to Cloudflare

In this document, you'll publish your event to a `workers.dev` address, set its secrets, and check it.

## 1. Log in to Cloudflare

```bash
pnpm --dir ../showrunner --filter @showrunner/worker exec wrangler login
```

Approve access from your browser.

## 2. Deploy

```bash
pnpm run deploy
```

This builds the website, then uploads it with the Worker. On your first deploy, wrangler asks you to pick a `workers.dev` subdomain. When it finishes, your site is hosted at:

```
https://<worker-name>.<your-subdomain>.workers.dev/live/
```

The `<worker-name>` is the `name` in your `wrangler.jsonc`.

## 3. Set your secrets

Run each command and paste the value when wrangler asks for it.

```bash
pnpm run secret SITE_PASSWORD
pnpm run secret ADMIN_KEY
pnpm run secret SESSION_SECRET
pnpm run secret PUBLIC_URL
```

| Secret | Value |
|---|---|
| `SITE_PASSWORD` | The password that every visitor enters |
| `ADMIN_KEY` | The master key that unlocks the admin page |
| `SESSION_SECRET` | A long random string, for example the output of `openssl rand -hex 32` |
| `PUBLIC_URL` | `https://<worker-name>.<your-subdomain>.workers.dev` |

Pick a different long value for `SITE_PASSWORD` and `ADMIN_KEY`. Secrets apply immediately, so don't redeploy after setting them.

If you need to protect check-ins with Discord authentication, add these two as well:

```bash
pnpm run secret DISCORD_CLIENT_ID
pnpm run secret DISCORD_CLIENT_SECRET
```

Then follow [Discord setup](discord-setup.md) to register the redirect address.

## 4. Check it

1. Open your `/live/` address and enter the site password.
2. Open `/live/admin` and enter your admin key.
3. Choose **Edit tournament** and add each player's Discord ID.
4. Open the site on your phone and confirm the countdown shows.

## Optional: Move to your own domain

Once your domain is on Cloudflare:

1. Open your instance's `wrangler.jsonc` and uncomment the `routes` block. Replace the example domain with yours.
2. Set `PUBLIC_URL` to `https://your-domain`.

   ```bash
   pnpm run secret PUBLIC_URL
   ```

3. In the Discord developer portal, add `https://your-domain/live/auth/discord/callback` under OAuth2 > Redirects.
4. Run `pnpm run deploy`.

## Update

Run `pnpm run deploy` again. Changes you saved on the admin page stay in place.
