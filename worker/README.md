# Criteria server (Cloudflare Worker, free plan)

Stores the one shared criteria list so everyone using the site sees and edits the same thing.
The site works without it: if `CRITERIA_API` in `docs/index.html` is empty, criteria are saved in
each browser instead.

## One-time setup

You need a free Cloudflare account (no card). From this `worker/` folder:

```
npx wrangler login                              # opens a browser to sign in
npx wrangler kv namespace create CRITERIA       # prints an id
```

Paste that id into `wrangler.toml` (`id = "..."`), then:

```
npx wrangler deploy                             # prints https://cbb-criteria.<you>.workers.dev
```

Set the shared login (you'll be prompted for each value; they're stored as Cloudflare secrets, never in the repo):

```
npx wrangler secret put AUTH_USER
npx wrangler secret put AUTH_PASS
```

Until both are set, the Worker refuses every request. To change the login later, run the same commands
again; everyone gets the login box on their next visit.

Put that URL in `docs/index.html` (`var CRITERIA_API = "https://cbb-criteria.<you>.workers.dev";`),
commit, and the next deploy uses it. The first visit seeds the server with the sheet's criteria.

## Try it locally (no account needed)

Create `worker/.dev.vars` (git-ignored) with a test login:

```
AUTH_USER=test
AUTH_PASS=test
```

then:

```
npx wrangler dev                                # serves on http://localhost:8787 with a local, throwaway store
```

Then open the site with `?api=http://localhost:8787`, e.g. `http://localhost:8000/?api=http://localhost:8787`.

## Notes

- Free plan limits are far above what this needs (KV: 100,000 reads and 1,000 writes per day).
- Everything (reading and editing) needs the shared username/password. The site asks once per browser and
  remembers it there; "Log out" (top right) forgets it. Use a long passphrase: there's no lockout after wrong tries.
- Anyone who has the login can edit or delete criteria. Use **Export** on the Criteria
  screen now and then as a backup; **Import** restores it.
- A change can take up to a minute to show up for people in other parts of the world (KV caching).
