# Parabellum character lookup

The existing `/profile` response is unchanged by default. The planner requests `stats=1` for a small set of equipment fields needed to compare Blizzard's equipped record with a published Forever card. The lookup never exposes secrets or accepts credentials from the frontend.

Deploy this file to the existing `parabellum-gear-profile` Worker, preserving its origin, existing Blizzard secrets, and rate-limit binding. Verify an allowed-origin profile lookup with and without `stats=1` before promoting the web update. Keep the new frontend and Worker on the same rollout; if the old Worker is still running, the site shows the known names but refuses to claim independently verified stats. With mismatches or incomplete item modifiers, equipped items remain unscored. These records cannot become acquisition candidates.

`node --test workers/gear-profile/worker.test.mjs gear-equipped-lookup.test.cjs`
