# Leveling icon data

The planner joins the client's [Item](https://wago.tools/db2/Item?build=1.60.1.71309) and [SpellMisc](https://wago.tools/db2/SpellMisc?build=1.60.1.71309) icon file IDs with [wowdev/wow-listfile](https://github.com/wowdev/wow-listfile) filenames, using only the IDs referenced by leveling-recipes.json. Images are served by Blizzard's render CDN. The tab uses a neutral placeholder when a matching icon is unavailable or fails to load. Icon metadata is fetched independently of the leveling calculator and auction sync.
