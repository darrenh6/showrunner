# Removing

Removing the event leaves the rest of your domain as it is.

The app owns:

- the address `your-domain/live` and everything under it
- Cloudflare Worker
- the secrets stored on that Worker
- one Discord application and its redirect addresses

## Remove it

1. Stop serving it. In the Cloudflare dashboard, remove the `/live` routes from the Worker, or delete the `routes` block in your instance's `wrangler.jsonc`. The address stops working at once.
2. Export anything you want to keep, such as your player list.
3. Delete the Worker from your instance folder. This removes its secrets and saved data.

   ```bash
   pnpm --dir ../showrunner --filter @showrunner/worker exec wrangler delete --config ../../../my-event/wrangler.jsonc
   ```

4. Delete your instance folder, and the software folder if you're done with it.
5. In the Discord developer portal, delete the redirect addresses, or delete the application.

## Pausing

To take the site offline and keep everything, change the site password to a value nobody has:

```bash
pnpm run secret SITE_PASSWORD
```

Set it back when you want the site up again.
