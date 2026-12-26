# Gear on a Budget

The static Gear Planner tab works with an equipped-only SimulationCraft export. Imports are parsed in the browser and are not stored or sent anywhere. Its catalog is derived from WoWSims Forever (MIT, see gear-data-LICENSE.txt), pinned to revision 9c28cd2e220fda3dd04c6506d3bd5140dc36827a, and joined by numeric item ID with the WoW Forever 1.60.1.71309 client ItemSparse table for restrictions. The auction quote uses the existing US Alliance export; the profile region does not change that market. The hourly sync is unchanged.

The planner explores combinations of regular armor and accessories with a bounded search and scores raw stat points against the user’s chosen priority. It does not claim a global optimum or simulate DPS. It protects known set or effect pieces and retains unfamiliar or special weapons. It skips unsupported purchases such as required professions, race/faction or reputation gates, random suffixes and bind-on-pickup items. Subtotals reflect the overall basket. A crafted upgrade quote excludes the crafter’s tip, and gear modifications, procs and set bonuses are not scored.

## Optional public character API

The name form uses GEAR_PROFILE_ORIGIN in index.html, now set to the verified production Worker. gear-profile-worker.mjs is an optional Cloudflare Worker with route /profile. Configure BLIZZARD_CLIENT_ID and BLIZZARD_CLIENT_SECRET as **server-side secrets** and a PROFILE_RATE_LIMIT binding (recommend five requests per 60 seconds per visitor). Default GEAR_ORIGIN is https://kingnibbles.github.io. Do not log names, credentials or profile responses. The Worker only returns selected fields from public profiles and does not request the player’s Battle.net credentials.

The Forever profile route is reported by developers on Blizzard’s forums but is not yet independently verified against a live authenticated response here. Before enabling the form, verify the name and equipment lookup against a public test character, the level-10/404 case, CORS, the rate limiter, and the site's Blizzard API Terms of Use obligations. Do not use the existing static export or a checked-in browser credential to work around this.

## Tests

Run node --test gear.test.cjs worker.test.mjs. The worker test mocks Blizzard responses; it does not verify live credentials.

## Level and source preview

Class and spec are selectable without a character import. An equipped-only export can supply class, level and the current gear for comparisons. Target level is optional and may not be below current level. Build the gold-limited set from Auction House and/or Crafting. Dungeon drops are independent suggestions, three per slot; they never enter the gold total. Dungeon records are generated with `python build-dungeon-sources.py /path/to/pinned/db.json`; only mapped phase-one items with known required levels and base stats are included. No estimated drop rates or claims about instance access. Spec presets are approximate and may share weights. Includes armor, accessories, and supported weapon setups.

Dec 11: the deployed Worker returned HTTP 502 for two publicly documented US test characters, as well as a syntactically valid unknown name. This does not distinguish an OAuth issue from an upstream API issue. The replacement Worker (version c3dfcf02) has since been deployed and verified with valid and missing characters; the Gear Planner UI remains unpublished. Worker secrets and auction workflow are unchanged.

Main spec is required; Secondary spec is optional. Results are separate plans with the same level, available sources and budget ceiling. Each plan independently uses the full budget. Presets that share stat weights can return identical gear.

Item names in recommended sets and dungeon results show a local tooltip with catalog base stats and level requirements. Hover, focus or tap a name; Escape closes it. These are not full in-game tooltips.

The tooltip fetches base-item details on demand from the public ForeverDB widget data endpoint. It sends the numeric item ID only (no credentials, referrer or character information), renders JSON as text, and uses the local catalog when offline. Unlike an in-game equipped item it cannot know character-specific transmog, enchants, or soulbound state. ForeverDB is a community source, not Blizzard.

Name lookup fills the public profile’s class, level, and equipped item IDs. It does not guess your talent spec. The browser sends only the name and region to the configured Worker. No Blizzard credentials or account login go in the browser. Use the manual reset to clear an imported profile. The download-only preview uses an explicit Example Priest fixture because the live Worker only allows the published site’s origin.

Weapons use the pinned WoWSims Forever weapon and dungeon overlay built with `python build-weapon-data.py /path/to/db.json`. Trade and craft offers remain limited to verified purchasable catalog items. Class capabilities are taken from WoWSims; the planner conservatively starts martial dual-wield recommendations at level 20 and does not infer learned weapon skills or playstyle/talent constraints. A two-hander clears the off-hand and is scored against both current slots. Unknown/protected equipped hand items prevent automatic swaps. Weighted weapon DPS is a leveling heuristic, not simulated damage. Dungeon entries are independent alternatives.

Optional per-spec single-stat focus ranks sets by the chosen gear stat, not the default weights. School-specific damage includes generic spell damage; rating focuses compare gear rating, not character-sheet percentages or buffs. Other stats may go down. Class-specific menu choices are intentionally limited to applicable stats.

The streamlined planner keeps core fields and source toggles visible and moves optional fields under Advanced options. Equipped now appears immediately after profile lookup (or after processing a /simc import) and is cleared when the profile is cleared. Item IDs are shown when a name is absent from local data; their hover can still load the full item tooltip.

## Catalog refresh: Forever 1.60.1.71619

The current catalog is generated by `refresh-gear-catalog.py` from the
December 25 client extract (metadata and SHA-256 digests in gear-forever-0.json)
and the December 26 WoWSims Forever commit
`a59f84187ff2fa2ce390c1d2c8fde059cc67f6ed`. Supply the pinned source files as
`kib-meta.json`, `kib-items.json`, `kib-item_sources.json`, `kib-quests.json`
from https://gblaku.github.io/wow-forever-kb/api/ and `sims.json` from that
WoWSims commit. Run `python refresh-gear-catalog.py /path/to/source` in the
repository. A new client build or WoWSims input must be reviewed before
updating pins. These are community-maintained data sources, not a guarantee
of all in-game items, drops, or character-specific eligibility.

The current verified catalog is inclusive of every supported equipment slot,
including entries previously confined to the equipped-only atlas. It uses
Forever-specific WoWSims stats where available (the client export can omit
innate weapon spell bonuses) and verified non-estimated client stats otherwise.
Formerly known items missing in both current inputs retain their displayed
names but are unscored until the current equipped-item evidence verifies them.
No future-phase, random-suffix, reputation-gated, unknown weapon type or known
restricted items are promoted to gear recommendations. Auction and crafting
still require trade eligibility and existing market-depth/craft data. Vendor
and raid acquisition are not added as new sources. Dungeon choices are only
named regular bosses from the audited allowlist; unverified, trash, rare and
randomly selected encounters remain excluded. The quest index includes current
reward links where minimum level, faction and class metadata are documented.
Because the market is US Alliance, quests default to Alliance but Horde and
neutral-only remain selectable. The site does not verify quest completion.

### Acquisition evidence (separate from verified stats)

Auction purchases require a current positive listing for the finished item.
Craft/commission recommendations additionally require positive current or 7-day
finished-item listing evidence, a historically observed finished item or exact
teaching pattern, a current listing for the exact teaching pattern, or a
documented trainer/vendor/quest source. Known rare crafts therefore remain
eligible when unlisted if evidence exists. Prices of materials alone never
prove a recipe is obtainable. The separate expandable list shows possible
upgrades with no acquisition evidence and excludes them from gains and costs.
A commission quote covers materials only, not pattern acquisition or tips,
and actual crafter availability is not guaranteed.

Generate `gear-availability.json` with
`python build-gear-availability.py /path/to/source` using matching Forever
`meta.json` and `item_sources.json` from the current client extraction.
The script joins the audited leveling recipe map, current spell links, and the
positive Alliance auction history in `wow_forever.db`; it does not treat
Classic fallback drop records or recipe existence as confirmed sources.
Refresh this index alongside the gear catalog on a build change. Meanwhile,
each normal auction refresh can automatically qualify a newly observed item
or currently listed exact pattern. No change to the hourly sync is required.

### Hotfix recovery and exact equipped variants

The initial client export leaves some revealed items as Classic estimates. The
supplement generated by `python build-gear-hotfix.py /path/to/tables
--quest-source /path/to/current-quest-source` uses current public Blizzard DB2
records via Wago (https://wago.tools; exact build **1.60.1.71619**, with
`useHotfixes=1`). The generated index records every input SHA-256. It adds
only matching, named IDs and computes supported base stats from the current
budget, armor, and weapon tables, not from Classic values. Existing verified
WoWSims statistics take precedence, including server-side weapon spell power.
Unrecognized bonus/effect or variant items are not promoted as fixed upgrade
candidates. Proc, set and unsupported effects remain outside raw stat scoring;
items with no reliable evidence remain unresolved. The optional quest additions
use the existing matching Forever quest source and require class/faction/minimum
level evidence. The original boss-only dungeon policy is unchanged.

Equipped random bonus variants are different from base-item records. When the
Blizzard Armory identifies the exact equipped slot and reports a matching
variant name and valid complete stat values, the planner displays and scores
that slot separately. It does not reuse those stats as the base item or for a
different equipped copy. An unknown variant is locked until its exact stats
are known. Actual in-game totals can also include talents, buffs, enchants
and other effects the planner does not simulate.

Game data © Blizzard Entertainment. Hotfix source: Wago Tools public DB2
exports. Re-run both the hotfix and availability generators when refreshing
the underlying client build; update version pins after reviewing the tables.
