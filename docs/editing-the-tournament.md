# Editing the tournament

You'll set up an event from the admin page, then run it. Changes you save there reach every open page immediately and need no redeploy.

## Open the editor

1. Go to `/live/admin` and enter your admin key.
2. Click **Edit tournament**.

## Set up the event

1. In **Event**, set the name, subtitle, start time and accent color. The start time uses your local time zone.
2. In **Games**, add each game. Set the players-per-team box to the number of players each team fields in that game.
3. In **Teams**, set each team's name and color. Paste an image link into the logo box to show a logo beside the name.
4. In **Players**, add each player with a name, a team and a Discord ID. To add many at once, click **Paste a list of players** and enter one per line as `name, team, discord id`, then click **Add these players**.

## Build the schedule

1. In **Schedule**, click **+ Match**, **+ Break** or **+ Custom** to add entries. To move an entry up or down use the arrow keys. Click ✕ to remove entries.
2. To fill the schedule in one go, click **Generate round robin**.
3. Type a match number in **with a break after match** before generating.
4. To change one match's worth, type points into the box on its row. Matches are worth their own points first, then their game's points, then the default under **Scoring**.

Under **Scoring**, set the default points per win. Choose **I enter team scores by hand** to type each team's total yourself.

## Set the lineups

When a team has more players than a game allows, pick who plays each match.

1. Set the game's players-per-team box under **Games**.
2. Open **Lineups**.
3. Click a player's name to add them to a match or remove them. If the size is exceeded, the count becomes red.
4. For a repeat of a game, click **Copy lineup from match N**, then change only the players who differ.
5. To split the playing time evenly, click **Auto-fill lineups evenly**. 

## Run the event

Open the **Live control** tab.

1. Click **checkin** under **Phase** to open the lobby. Players lock in under their team.
2. Click **schedule** when the event starts.
3. Click **Next** to move to the next match or break, and **Back** to return.
4. Click a team's **won** button on a match to record the winner.
5. Click **done** at the end to show the final result.

### Modifying check-ins

Under **Check-ins**:

1. Click **Undo last check-in** to remove the most recent one. Click it again to remove the one before.
2. Click a player's name to check them in, or click it again to undo that check-in.
3. Click **Reset all check-ins** to clear everyone.

A player undoes their own check-in with the **Undo check-in** link under their button.

### Fix winners

Under **Schedule**:

1. Click **Clear** next to a match to remove its winner.
2. Click **Reset all winners** to clear every result.

## Turn Discord on or off

On **Live control**, use **Require each player to sign in with Discord**.

- On: each player signs in and checks in as themselves, with Discord IDs and avatars in use.
- Off: all Discord feature is disabled. Users can check-in by clicking on their portrait.

## Edit the config file

`tournament.config.ts` in your instance holds the starting version of your event. Change it for the defaults a fresh deployment should start with, then run `pnpm run deploy`. Changes you saved on the admin page take priority over the file. Click **Reset to file version** in the editor to return to it.

If you change the roster or schedule during play, check-ins and winners that no longer match are dropped.

The `slug` and the `auth` settings, including `adminDiscordIds`, are set in the config file.
