<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project availability rule

The dataset's `is_open` flag is the required closed-restaurant gate. By default, ordering ignores `open_hours` so stable dataset-ID checks such as `get_menu(R001)` and `add_to_cart(D0001)` work at any clock time while `is_open` is true. Set `ENFORCE_OPEN_HOURS=true` only when Asia/Kolkata time-window enforcement is desired; its default is `false`.

`npm run eval` is a full-dataset submission check and must use all 40 distinct rows in `data/intents.json`.
