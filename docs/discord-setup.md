# Discord setup

With Discord sign-in on, each player authenticates by signing in with their Discord account. You'll create a Discord application, give the app its keys, and link each player to an account. This guide should only take about five minutes.

## 1. Create the application

1. Go to https://discord.com/developers/applications and click **New Application**.
2. Open **OAuth2**. Copy the **Client ID**, then click **Reset Secret** and copy the **Client Secret**.
3. Under **Redirects**, add the callback address for each place you run the site:

   | Where | Redirect |
   |---|---|
   | Your computer | `http://localhost:5173/live/auth/discord/callback` |
   | Live | `https://<your-address>/live/auth/discord/callback` |

   The address must match what you type in the browser, including `http` or `https`.

## 2. Add the keys

On your computer, open `.dev.vars` in your instance folder. Delete the `AUTH_PROVIDER=roster-pick` line and fill in:

```
DISCORD_CLIENT_ID=...
DISCORD_CLIENT_SECRET=...
```

For the live site, run these from your instance folder and paste each value:

```bash
pnpm run secret DISCORD_CLIENT_ID
pnpm run secret DISCORD_CLIENT_SECRET
pnpm run secret SESSION_SECRET
pnpm run secret ADMIN_KEY
pnpm run secret PUBLIC_URL
```

## 3. Link each player to an account

1. In Discord, open Settings > Advanced and turn on **Developer Mode**.
2. Right-click a player and choose **Copy User ID**.
3. In your `tournament.config.ts`, put the ID on the player. Put your own ID in `adminDiscordIds`:

   ```ts
   roster: [{ id: "a1", name: "Player A1", teamId: "team-a", discordId: "123456789012345678" }],
   auth: { provider: "discord", adminDiscordIds: ["YOUR_DISCORD_ID"] },
   ```

You can also paste IDs on the admin page under **Edit tournament** > **Players**.

When a player signs in and isn't on the roster yet, the page shows them their Discord ID. They send it to you and you add it.

## 4. Show every avatar

A player's avatar appears once they sign in. To load every avatar up front:

1. In your Discord application, open **Bot** and click **Reset Token**. Copy the token.
2. Set it.

   ```bash
   pnpm run secret DISCORD_BOT_TOKEN
   ```

   On your computer, add `DISCORD_BOT_TOKEN=...` to `.dev.vars`.

3. Save your roster on the admin page. The app fetches an avatar for each player with a Discord ID. Click **Refresh avatars from Discord** in the editor to fetch them again. Each avatar is kept for a day.

## Turn Discord off

On the admin page, open **Live control** and clear **Require each player to sign in with Discord**. Players then click their own name to check in. See [Editing the tournament](editing-the-tournament.md).

For a local run without Discord, keep `AUTH_PROVIDER=roster-pick` in `.dev.vars`. To change the method in your config, set `auth.provider` to `roster-pick` or `open`.
