# Gear on a Budget

The static Gear Planner tab works with an equipped-only SimulationCraft export. Imports are parsed in the browser and are not stored or sent anywhere. Its catalog is derived from WoWSims Forever (MIT, see gear-data-LICENSE.txt), pinned to revision 9c28cd2e220fda3dd04c6506d3bd5140dc36827a, and joined by numeric item ID with the WoW Forever 1.60.1.71309 client ItemSparse table for restrictions. The auction quote uses the existing US Alliance export; the profile region does not change that market. The hourly sync is unchanged.

The planner explores combinations of regular armor and accessories with a bounded search and scores raw stat points against the user’s chosen priority. It does not claim a global optimum or simulate DPS. It protects known set or effect pieces and retains weapons, off-hands and ranged gear. It skips unsupported purchases such as required professions, race/faction or reputation gates, random suffixes and bind-on-pickup items. Subtotals reflect the overall basket. A crafted upgrade quote excludes the crafter’s tip, and gear modifications, procs and set bonuses are not scored.

## Optional public character API

The name form stays hidden until GEAR_PROFILE_ORIGIN in index.html is set to the origin of a deployed, verified profile service. gear-profile-worker.mjs is an optional Cloudflare Worker with route /profile. Configure BLIZZARD_CLIENT_ID and BLIZZARD_CLIENT_SECRET as **server-side secrets** and a PROFILE_RATE_LIMIT binding (recommend five requests per 60 seconds per visitor). Default GEAR_ORIGIN is https://kingnibbles.github.io. Do not log names, credentials or profile responses. The Worker only returns selected fields from public profiles and does not request the player’s Battle.net credentials.

The Forever profile route is reported by developers on Blizzard’s forums but is not yet independently verified against a live authenticated response here. Before enabling the form, verify the name and equipment lookup against a public test character, the level-10/404 case, CORS, the rate limiter, and the site's Blizzard API Terms of Use obligations. Do not use the existing static export or a checked-in browser credential to work around this.

## Tests

Run node --test gear.test.cjs worker.test.mjs. The worker test mocks Blizzard responses; it does not verify live credentials.
