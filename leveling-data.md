# Profession leveling source data

`leveling-recipes.json` is a snapshot for WoW Forever client build **1.60.1.71309**. Reagents, output IDs/counts, skill points, and difficulty are joined by spell ID and profession from the [client's SkillLineAbility, SpellReagents, and SpellEffect tables](https://wago.tools/db2/SkillLineAbility?build=1.60.1.71309). Trainer learn ranks and known teaching items come from the existing recipe-audit catalog, with older trainer ranks supplemented by [Pimptasty's MIT-licensed LibProfessionDB 1.10.1](https://www.curseforge.com/wow/addons/libprofessiondb/files/9653856). See [license](leveling-data-LICENSE.txt). Supplemental trainer sources are explicitly marked as unconfirmed in Forever. Update by rejoining newer Forever client tables with the audited recipe catalog; do not replace Forever data with Retail or Classic Era tables.

Each row is `[spellId, name, minSkill, yellow, gray, points, outputItemId, outputCount, [[reagentId,count],…], teachingItemId, trainerSourceUnconfirmed]`. A zero ID means none. Data covers eight crafting professions; some unconfirmed recipes, cooldown crafts, and unknown sources are excluded.

The planner compares short batches, not every possible route. The modeled chance is 100% while orange and decreases linearly from yellow to gray. Actual results, player bonuses, and recipe availability can differ. It applies the existing vendor prices and remaining Alliance auction listing quantities across the entire plan. Trainer fees, rank books, gear, tools, and resale proceeds are not counted. No data export or scheduler files are changed.

Run deterministic tests with `node --test profession-leveling.test.cjs`.
