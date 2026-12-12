# Quest reward index

The **quest records and reward links** in `gear-quests.json` are a compact selection of factual data from the [WoW Forever Armory API](https://github.com/gBlaku/wow-forever-kb#data-api), which derives its Forever quest data from [QuestieDB](https://github.com/Questie/QuestieDB) ([upstream license and notices](https://github.com/Questie/QuestieDB/blob/master/LICENSE.md), [GPL v3](https://www.gnu.org/licenses/gpl-3.0.html)). This attribution applies to the standalone quest index, not the rest of the application.

The index records the source build, data timestamp, and source checksums. To regenerate it, download the four files documented in `build-gear-quests.py` from the source and run the script beside the existing audited gear catalog and equipped atlas. The generator filters out non-equipment, unknown quest restrictions, and items without verified stats in the planner. It does not import Classic-only item stats. Verified item stats continue to come from the planner's existing sources.

The source does not distinguish all guaranteed rewards from choices, so the planner conservatively counts at most one item per quest. It filters published level, faction, and class fields; it does not model quest completion, race-only availability, reputation or chain prerequisites. A matching row is not a claim of account-specific availability.
