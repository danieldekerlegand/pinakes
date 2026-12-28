# pinakes

**The definitive open, interactive atlas of human language and culture across geography
and time.** Human cultural knowledge — languages, cuisines, religions, migrations,
archaeology, genetics — is scattered, siloed by domain, and rarely temporally or
geographically situated in one correlatable model. pinakes builds the open reference
where it is: a **Wikidata-anchored canonical graph** in which every entity is situated in
time and space and "Yamnaya → Persians" is a traversable path — explored through an
interactive atlas of 8,600+ languages and 15+ cultural domains (cuisine, music, religion,
writing systems, deities, myth, trade, genetics, …), each cross-linked through etymology
chains, the cultural-lineage DAG, and cross-domain correlation.

<!-- roadmap:start -->
<!-- Rendered from .github/roadmap/roadmap.json by scripts/roadmap-tracker.mjs; do not edit by hand. -->
## pinakes — roadmap and loop tracker

The world-cultures atlas and the ecosystem's knowledge authority (Wikibase canonical since 2026-08-21; Neo4j/DuckDB derived). 46 tasklists are done and CI is green on the working branch, but main has been red since August, some corpus data is still wrong or missing, and the React app is feature-wide but visually a generic scaffold. Left: data truth, rosetta's replacements, and an atlas-first UI gauntlet.

**61 of 103 items done** — 6 todo · 5 in-progress · 7 review · 6 decision owed · 16 blocked · 2 parked · 61 done. *Updated 2026-12-28 15:21.*

<img src=".github/roadmap/overall.svg" width="640" alt="61 of 103 items done">

*One segment per item: green done · striped blue in progress · purple in review · amber decision owed · red blocked · light grey parked · grey not started.*

### Where things stand

| Loop lane | Status | Working on | Round | Harness · machine | Updated | Latest |
|---|---|---|---|---|---|---|
| pinakes backlog and UI gauntlet | ▶ active | `ui-design-system` · critic round | 1 | claude-code · cloud session | 2026-12-28 15:07 | Every finding of the second blind round is answered in code; browser tests and new pictures of all screens are running, then three fresh blind judges. |

**Waiting on the operator:** `op-ui-scope` Which experimental screens stay primary and which move to a lab area · `op-public-hosting` Host a public instance? (gates launch, SEO, community) · `op-wikibase-ops` Where Wikibase runs and the MariaDB backup schedule · `op-translate-proxy` Keep the Google Translate proxy or route text translation through agora · `dead-routes` Decide on 98 uncalled API routes and 37 test-only modules · `op-draft-review-key` Approving an AI draft writes to the corpus without the API key that approving any other contribution needs. Kept so on purpose in the port; keep it, or ask for the key?

**Recently done:** `home-search-pages` (2026-12-28) · `fix-map-sample-fallback` (2026-12-28) · `fix-map-overlaps` (2026-12-28) · `fix-route-drawer-over-popup` (2026-12-28) · `fix-language-refs` (2026-12-28)

| Wave | Theme | Focus | Progress |
|---|---|---|---|
| 0 | Shipped | The Wikibase programme and the licence work | <img src=".github/roadmap/wave-0.svg" width="220" alt="5 of 5"> 5 / 5 |
| 1 | Decisions owed | Hazards, scope and hosting | <img src=".github/roadmap/wave-1.svg" width="220" alt="3 of 12"> 3 / 12 |
| 2 | Truth and green | Red CI, the overwrite hazard, fabricated geography, placeholders | <img src=".github/roadmap/wave-2.svg" width="220" alt="32 of 42"> 32 / 42 |
| 3 | Data truth | Browser-verify, licence unknowns, lineage, dead routes | <img src=".github/roadmap/wave-3.svg" width="220" alt="6 of 9"> 6 / 9 |
| 4 | Replace hand-rolled parts | turf/d3, FTS5, one HTTP client, a palette | <img src=".github/roadmap/wave-4.svg" width="220" alt="7 of 8"> 7 / 8 |
| 5 | UI gauntlet | The atlas, iterated until a blind judge is wowed | <img src=".github/roadmap/wave-5.svg" width="220" alt="7 of 19"> 7 / 19 |
| 6 | Growth | Data, adapters, launch | <img src=".github/roadmap/wave-6.svg" width="220" alt="1 of 8"> 1 / 8 |

### Before / after

**`ui-atlas-home`** — The atlas, 1440 wide

| Before | After |
|---|---|
| <img src=".github/roadmap/shots/ui-atlas-home/map-before.jpg" width="400" alt="before"> | <img src=".github/roadmap/shots/ui-atlas-home/map-after.jpg" width="400" alt="after"> |

**`ui-design-system`** — The timeline, 1440 wide, dark

| Before | After |
|---|---|
| <img src=".github/roadmap/shots/ui-design-system/timeline-before.jpg" width="400" alt="before"> | <img src=".github/roadmap/shots/ui-design-system/timeline-after.jpg" width="400" alt="after"> |

<details><summary><b>Every item, by wave</b></summary>

| Wave | Item | What | Status | Category | Comes from |
|---|---|---|---|---|---|
| 0 | `wikibase-cutover` | Wikibase programme: assessment GO, ontology, import, read-index, cutover | done | replace | completed/120–124 |
| 0 | `licence-tiering` | Licence tiering at ingest; publishing refuses share-alike and NC rows | done | fix | completed/117 |
| 0 | `original-work-cc0` | 1,965 in-repo rows dedicated CC0-1.0 | done | fix | completed/140 |
| 0 | `souffle-splink` | Soufflé replaces the Datalog evaluator; splink replaces difflib | done | replace | completed/130 |
| 0 | `key-rotation` | Key rotation, .env purge, history rewrite | done | fix | completed/103, 141 |
| 1 | `op-gemini-generators` | Delete or fence the Gemini generators that overwrite the corpus<br>*Operator decided 2026-12-24: delete.* | done | fix | rosetta DECISIONS (pinakes) |
| 1 | `op-ui-scope` | Which experimental screens stay primary and which move to a lab area<br>*AR, ancestry/DNA, immersive, hypotheses, quiz, scraper, AI review* | decision | feature | backlog scan 2026-12-23 |
| 1 | `op-public-hosting` | Host a public instance? (gates launch, SEO, community) | decision | feature | PRD §17 |
| 1 | `op-wikibase-ops` | Where Wikibase runs and the MariaDB backup schedule | decision | unblock | D4B §6 |
| 1 | `op-translate-proxy` | Keep the Google Translate proxy or route text translation through agora | decision | replace | routers/translate.py |
| 1 | `op-revoke-gemini-key` | The owner of the leaked Google key revokes it<br>*No contact address on record* | blocked | unblock | ROADMAP Phase A |
| 1 | `op-draft-review-key` | Approving an AI draft writes to the corpus without the API key that approving any other contribution needs. Kept so on purpose in the port; keep it, or ask for the key? | decision | operator | code critic, 2026-12-25 |
| 1 | `fix-etymology-direction` | The etymology trace and text-analysis routes follow links from the older word to the newer and call the result its origin, so coffee and democracy come out English<br>*Passed twice in a row (9, 9) with the full gate green.* · rounds 7 → 7 → 8 → 9 → 9 | done | fix | found while rebuilding the text analyzer, 2026-12-25 |
| 1 | `fix-settlement-years` | Settlement years with a lost minus sign: Nineveh abandoned 612 CE in one row and 612 BCE in its twin; six cities recorded twice<br>*Waits on op-wikibase-ops: a correction to the canonical rows. Done when: no settlement has a sign error against its duplicate, and each city has one record.* | blocked | fix | found on /mesopotamia |
| 1 | `fix-haplogroup-parents` | Haplogroup K is recorded as a child of H; it belongs beside it, under HIJK<br>*Waits on op-wikibase-ops: a correction to the canonical rows. The page does not draw the chain of parents until then.* | blocked | fix | found on /ancestry |
| 1 | `fix-canonical-etymology-edges` | The canonical export writes word origins backwards: 1,916 edges say Latin is derived from French<br>*Done when: all four relationship tables export from the younger or taking side to the older or giving one (French is derived from Latin), in both the TypeScript exporter and the service's reader; calques, whose rows run both ways, export no direction; the Wikibase worked example matches; tests on the real corpus fail if any table is turned round. Found: all four tables were reversed, not only word origins. The lugh repository's copies need a re-export (outside this session's reach).* · rounds 7 → 6 → 9 → 9 | done | fix | critic, 25 Dec |
| 1 | `fix-calque-direction` | Calque rows run the wrong way for words first made in English (breakfast from petit déjeuner)<br>*Data fix in Wikibase, so it waits on op-wikibase-ops. er1983-85 and er1988-94 have the English word as the copy; nothing reads a direction from calques meanwhile.* | blocked | fix | critic, fix-etymology-direction round 2 |
| 2 | `fix-ci-convergence-qa` | convergence-qa: run vitest with the web config so aliases resolve<br>*Done when: the convergence-qa job is green on this branch, running vitest through web/vitest.config.ts.* · rounds 9 → 9 | done | fix | CI run 34664323780 |
| 2 | `fix-ci-engine-job` | Fix the failing pinakes-engine CI job (exit 2)<br>*Done when: pinakes-engine job is green on Linux with translation-py still a hard dependency, the sidecar image builds, and no doc still calls it blocked.* · rounds 4 → 7 → 9 → 9 | done | fix | CI |
| 2 | `fix-ci-e2e` | e2e workflow installs uv/Python so the server boots<br>*Accepted by the operator on 2026-12-25.* · rounds 5 → 9 → 8 → 9 → 5 | done | fix | .github/workflows/e2e.yml |
| 2 | `fix-ci-node24` | Move Actions off deprecated Node 20<br>*Done when: no workflow pins Node 20 or a Node-20 action, and runs carry no deprecation annotation.* · rounds 9 → 9 | done | fix | CI annotations |
| 2 | `fix-gemini-overwrite` | Stop /api/scraping/{families,mythology} overwriting the corpus TSVs<br>*Done when: no route, module or button writes unreviewed model output into the corpus, both paths answer 501 retired and name the published-source commands, and the gate is green. Built; awaits critic rounds.* · rounds 6 → 8 → 9 → 8 → 9 → 9 | done | fix | routers/scraping.py |
| 2 | `fix-empires-timeline-cols` | Repair 67 empires-timeline rows with language arrays in the licence column<br>*Done when: no lexicon holds a second table under the first, /api/empires-timeline and /api/map/empires-timeline both serve real rows, and the licence column holds licences only.* · rounds 7 → 9 → 9 → 9 | done | fix | corpus-tier-report.json |
| 2 | `fix-correlation-queries` | Re-curate the four 'Interesting Queries' that return nothing<br>*Five rounds used, last score 8. Its two minors are fixed: the third query says dates are not compared, and shared languages are named. That has not been judged. Accepted by the operator on 2026-12-28.* · rounds 7 → 9 → 7 → 7 → 8 | done | fix | browser-verification-coverage.md |
| 2 | `fix-fabricated-geography` | Replace made-up elevation and water checks with real DEM data, or remove them<br>*Five rounds without two passes in a row (6, 4, 9, 8, 9). The last round had no blockers or majors. Remaining gap: live elevation tiles were never reached, because the sandbox blocks their host. Operator: accept as done? Accepted by the operator on 2026-12-28.* · rounds 6 → 4 → 9 → 8 → 9 | done | fix | terrain-route-utils.ts |
| 2 | `fix-explore-placeholders` | Build real Sankey, Chord and treemap views in /explore<br>*Done when: every view /explore offers draws that dataset's real records (Sankey, chord and treemap included), views a dataset cannot support are gone, and a browser test walks every dataset and view.* · rounds 6 → 7 → 9 → 9 | done | fix | data-explorer.tsx |
| 2 | `docs-truth` | ROADMAP 'nothing gates this file'; docs claim green while CI is red<br>*Five rounds used, none passing. All four majors and three minors of the last round are fixed; that has not been judged. Accepted by the operator on 2026-12-28.* · rounds 5 → 7 → 6 → 6 → 5 | done | fix | ROADMAP.md |
| 2 | `fix-map-sample-fallback` | Maps draw invented sample ranges, sites, civilizations and routes when the API returns nothing<br>*Five rounds used; the last one passed (9). Gap: a layer that is empty beside a full one says nothing. Accepted by the operator on 2026-12-28.* · rounds 6 → 6 → 7 → 7 → 9 | done | fix | found by pinakes-main |
| 2 | `fix-orphan-gitlinks` | sources/glottolog and sources/url-nlp are gitlinks with no .gitmodules entry; every CI job warns<br>*Done when: the repo tracks no gitlink without a .gitmodules entry, nothing reads the two paths as submodules, and CI runs without the warning* · rounds 9 → 9 | done | fix | found by pinakes-main |
| 2 | `ci-full-gate` | CI runs one vitest file and no service tests; run the whole gate<br>*Accepted by the operator on 2026-12-25.* · rounds 7 → 9 → 5 → 5 → 9 | done | fix | found by pinakes-main |
| 2 | `fix-ingredient-origins` | /api/ingredient-origins is a 500: the loader asks for columns the TSV no longer has<br>*Two passes in a row.* · rounds 7 → 5 → 6 → 9 → 7 → 9 → 9 | done | fix | found by pinakes-main |
| 2 | `fix-null-island` | Loaders turn missing coordinates into 0,0, so hundreds of records claim a spot in the Atlantic<br>*Two passes in a row.* · rounds 3 → 8 → 8 → 9 → 9 | done | fix | found by pinakes-main |
| 2 | `fix-tsv-direct-writes` | Send accepted AI drafts and bulk imports through Wikibase, not straight into the TSVs<br>*Needs a running Wikibase to write to: waits on op-wikibase-ops (where it runs).* | blocked | fix | contributions/ai_review.py, dataset/bulk_import.py |
| 2 | `fix-familyless-languages` | 213 languages with no family, Basque and Sumerian included, are missing from the whole site<br>*Two passes in a row.* · rounds 8 → 8 → 8 → 9 → 9 | done | fix | found by pinakes-main |
| 2 | `fix-hand-drawn-ranges` | The default map shows 8 hand-drawn language boxes while 3,880 published Glottography ranges sit unused<br>*Done when: the default map opens on the published Glottography ranges with their source and licence, hand-drawn outlines are a separate layer that says they are approximate, and a browser test holds both.* · rounds 7 → 9 → 9 | done | fix | found by pinakes-main |
| 2 | `fix-empire-identity` | Persian Empire and Achaemenid Empire are one empire under two ids, and founding phases have predecessor and successor swapped<br>*A corpus correction, so it must be a Wikibase edit: waits on op-wikibase-ops (where it runs).* | blocked | fix | found by pinakes-main |
| 2 | `fix-language-refs` | About 850 language references in 20 files match no language, because they are names or macrolanguage codes; exact name and ISO matches would settle 386<br>*Five rounds: 5, 6, 7, 6, 7 of 10. Every ISO code or exact name with a certain record now resolves, and codes for a group name the group. The last major (sem, three Arabic ranges named Proto-Semitic) is fixed after the fifth round and not judged again. Left: sqi shows as Standard Albanian. Accept, or ask for another round. Accepted by the operator on 2026-12-28.* · rounds 5 → 6 → 7 → 6 → 7 | done | fix | found by pinakes-main |
| 2 | `fix-correlate-memory` | Correlating languages with languages by geography compares every pair and exhausts the server's memory<br>*Done when: any pair of domains the page offers answers without memory growing with the number of pairs, a test bounds how much is read, and rankings are unchanged.* · rounds 9 → 9 | done | fix | critic of 1fac901a |
| 2 | `fix-civilization-dates` | 81 civilizations with no recorded start are dated to 0 CE and drawn as bars to today<br>*Done when: an undated civilization is served and drawn as undated on the map, the timeline and in correlations, and a browser test holds the timeline.* · rounds 9 → 9 | done | fix | critic round 2026-12-24 |
| 2 | `fix-enhanced-distance` | Comparing some language pairs (eus with sux, swa with jav) answers 500 because their tense-aspect-mood cells are not lists<br>*Done when: every pair and every nearest-language query with grammar data answers 200, and a live-corpus test holds it.* · rounds 9 → 9 | done | fix | critic round 2026-12-24 |
| 2 | `fix-family-refs` | Haplogroups name 154 language families, and only 27 by an id that exists; exact names would settle 42 more<br>*Done when: a haplogroup's language families resolve to a record when one can be meant, and people read names, not ids.* · rounds 6 → 8 → 9 → 9 | done | fix | critic round 2026-12-24 |
| 2 | `fix-ingredient-provenance` | Ingredient origins and cooking techniques leave out the source, confidence and licence their rows carry<br>*Done when: both routes serve source, link and licence, and both panels show them, or say the licence is unknown.* · rounds 8 → 8 → 9 → 9 | done | fix | critic round 2026-12-24 |
| 2 | `fix-duplicate-languages` | Latin, Akkadian, Aramaic, Coptic and Bambara are each in languages.tsv twice under two ids<br>*A corpus correction, so it must be a Wikibase edit: waits on op-wikibase-ops (where it runs).* | blocked | fix | critic round 2026-12-24 |
| 2 | `fix-map-comparison` | The map's year comparison clips panes that have no size and reads layers the default map does not load, so its two sides do not show their own years<br>*Five rounds: 7, 8, 7, 6, 7. The gap the last round found is fixed: the Layers panel now turns a layer on and off for both sides of a comparison, and a browser test holds it. No critic has judged that fix. Decide: accept it, or give it more rounds. Accepted by the operator on 2026-12-28.* · rounds 7 → 8 → 7 → 6 → 7 | done | fix | critic round 2026-12-24 |
| 2 | `fix-miscoded-languages` | Eight records name a language by another language's ISO code (mro, xel, occ, msc, miz, tig)<br>*Waits on op-wikibase-ops. mro, xel, occ, msc, miz and tig are left as written. Eighteen records use another language's code (tsv.MISCODED_RECORDS); the service leaves those references out until they are corrected.* | blocked | fix | critic round 2026-12-24 |
| 2 | `fix-timeline-tooltip` | The civilization timeline's tooltip calls an empire a family and its population its speakers<br>*Done when: the tooltip says civilization and population.* · rounds 7 → 7 → 9 → 9 | done | fix | critic round 2026-12-24 |
| 2 | `fix-civilization-languages` | Civilizations list languages they did not speak, such as Turkish for the Mongol Empire and Yoruba for Mali<br>*Blocked on op-wikibase-ops: the rows must be corrected in Wikibase from a source. The suggested query built on them is withdrawn.* | blocked | fix | critic round 2026-12-24 |
| 2 | `fix-ai-review-undecided` | Approving an AI draft accepts fields the reviewer never looked at, low-confidence ones included<br>*Done when: approval needs a decision on every field and a named reviewer, on the page and in the API, and tests hold both.* · rounds 9 → 9 | done | fix | critic round 2026-12-24 |
| 2 | `fix-map-labels` | Map labels are cut to fragments at the edge of their shape, such as LAINS CRE for Plains Cree<br>*Done when: a region's name shows whole or not at all at every zoom, never overlaps another region's name, stays on its region after a pan, and a browser test holds it.* · rounds 6 → 9 → 7 → 9 → 9 | done | fix | critic round 2026-12-24 |
| 2 | `fix-ai-draft-rows` | Approving an AI draft writes a short row that breaks analytics, can repeat, and drops edited coordinates<br>*Five rounds: 5, 7, 7, 7, 9. No blocker or major is left; one more 9 would have closed it, but the limit is five rounds. Operator: accept? Accepted by the operator on 2026-12-28.* · rounds 5 → 7 → 7 → 7 → 9 | done | fix | critic round, 24 Dec |
| 2 | `fix-hidden-failures` | AI review, What was here? and Mesopotamia show a failed request as an empty result<br>*Done when: AI review, What was here? and Mesopotamia each say that a request failed.* · rounds 9 → 9 | done | fix | critic round, 24 Dec |
| 2 | `fix-odd-families` | Standard Arabic is filed under Zaparoan and Siberian Yupik under Esselen<br>*Waits on op-wikibase-ops: the family is part of the record. arb and ess in languages.tsv.* | blocked | fix | critic round, 24 Dec |
| 2 | `fix-distance-random` | A linguistic distance changed on every request<br>*Done when: one pair of languages has one distance, whichever comes first, and a browser test compares it with the page. Two critics running gave 9.* · rounds 5 → 5 → 6 → 9 → 9 | done | fix | found while strengthening e2e, 24 Dec |
| 2 | `fix-wordless-comparison` | Word Comparison offers thousands of languages that have no words, such as Yue<br>*Done when: Word Comparison offers only languages that have a word list, and a browser test finds words for both it picks.* · rounds 9 → 9 | done | fix | found while strengthening e2e, 24 Dec |
| 2 | `fix-art-lineage-links` | Two of the four art-style evolutions point at the wrong traditions (Renaissance rows linked to Islamic and Chinese art)<br>*Rows art-004__art-009 and art-002__art-010 describe the Italian Renaissance but link Islamic Geometric Art and Chinese Landscape Painting. The rows live in Wikibase, so this waits on op-wikibase-ops. Done when: both rows end at a Renaissance tradition, or are withdrawn.* | blocked | fix | critic, round 1 of fix-canonical-etymology-edges |
| 2 | `fix-contact-direction` | Three rows name the wrong giver: lc-058 (Russian words in Mongolian), lc-037 (Italian influence on French), er3460 (aceite from oleum, not Arabic)<br>*The rows live in Wikibase, so this waits on op-wikibase-ops. lc-037 describes influence both ways and may need two rows. Done when: each row's giver matches its own description, and aceite answers Arabic alone.* | blocked | fix | critic, round 2 of fix-canonical-etymology-edges |
| 2 | `fix-correlation-false-none` | The correlation screen says no languages and civilizations overlap in time, because languages are never compared by date<br>*Done when: every pair and tie answers from the dates and places on record, a tie by place names the places on record beside the distance (the distance stands alone only where neither record has a place name), and an empty answer never claims more than the records show. Five rounds (5, 7, 8, 7, 7) without the two passes in a row that done needs. No round since the second found a false none. The last major, a capital named as if the distance ran from it, is fixed since and not judged again. Left open: civilizations are measured from the middle of their earliest borders, and the page says so; six languages with contradictory status run to today. Accepted by the operator on 2026-12-28.* · rounds 5 → 7 → 8 → 7 → 7 | done | fix | critic, round 5 of ui-correlation-narrow |
| 2 | `fix-doubled-settlements` | 82 settlements recorded twice with different years, and Hastings on the wrong side of Greenwich<br>*Waits on op-wikibase-ops: a correction to canonical data. 82 settlement names stand twice within a few km (Nineveh is abandoned in 612 CE in one row and 612 BCE in the other). battle-hastings has longitude -0.4856, and the field is at +0.4856. Until then search lists each once and the page says it is recorded twice.* | blocked | fix | found by the search critic |
| 2 | `fix-family-roots` | 100 branches stand as families because their top family lost its Glottolog link: Malayo-Polynesian apart from Austronesian, Burmo-Qiangic from Sino-Tibetan<br>*Waits on op-wikibase-ops. The curated rows austronesian, sino_tibetan and their like carry no glottocode, so branches read from Glottolog under aust1307 or sino1245 have an empty parent_id. Done when: every family Glottolog calls a branch has its parent, and Austronesian and Sino-Tibetan head the tree.* | blocked | fix | third blind round: tree, map and embed |
| 3 | `browser-verify-rest` | Browser-verify the 19 surfaces that are only unit-tested<br>*Five rounds: 5, 6, 7, 7, 8. No blockers or majors are left. Remaining: the coverage page should list the weaker checks (writing systems, embed, word comparison), /ar-history has no functional test, and no browser test sends a real AI approval. Accepted by the operator on 2026-12-28.* · rounds 5 → 6 → 7 → 7 → 8 | done | unblock | browser-verification-coverage.md |
| 3 | `licence-unknown` | Curate the 131k unknown-licence rows (121k are words.tsv)<br>*Waits on op-wikibase-ops: a licence is part of the record, so it is written in Wikibase. 121,632 of the rows are words.tsv, which docs/archive/MIGRATION_SUMMARY.md says was the NorthEuraLex 0.9 forms file, so one check of that release's licence settles most of it.* | blocked | unblock | corpus-tier-report.json |
| 3 | `lineage-endpoints` | Resolve 83 of 95 unresolved lineage-DAG endpoints<br>*Waits on op-wikibase-ops. 83 endpoints name proto-languages and states with no record, such as proto_germanic and shang_dynasty. They need records or an agreed match to existing families, both of which are corpus edits.* | blocked | unblock | cross-domain-lineage-coverage.json |
| 3 | `dead-routes` | Decide on 98 uncalled API routes and 37 test-only modules<br>*Which of the 98 routes with no caller here are used from outside? Recommended: keep the routes, since the frozen API lists them, and delete the modules only tests import.* | decision | unblock | dead-code-undecidable-us3.md |
| 3 | `fix-map-unmount` | The map disappears behind a spinner each time a layer loads<br>*Done when: a layer that loads or refetches never takes the map off the page, the view keeps its place, and a browser test holds it.* · rounds 7 → 9 → 5 → 9 → 9 | done | fix | found by pinakes-main |
| 3 | `fix-data-overview-coverage` | Data Overview says no language has dates or a script<br>*Done when: Data Overview counts 1,099 languages with dates and 922 with a script, and a browser test holds it.* · rounds 9 → 9 | done | fix | browser survey |
| 3 | `fix-endangered-share` | Endangered dashboard: 58% leaves out 7,599 languages of unknown status<br>*Done when: the share says how many languages it covers and how many have no recorded status.* · rounds 9 → 9 | done | fix | browser survey |
| 3 | `fix-survey-displays` | Mesopotamia founding dates bunch up, hypotheses map opens on empty sea, profile report prints ids<br>*Done when: older cities sit further left, every prediction is on the map when it opens, the profile report prints names, and browser tests hold all three.* · rounds 6 → 6 → 6 → 9 → 9 | done | fix | browser survey |
| 3 | `fix-ocean-predictions` | Undiscovered-site predictions fall in open ocean on sea crossings<br>*Done when: no predicted site lies in open sea, judged by a 1-degree land grid made from Natural Earth, and tests hold it.* · rounds 9 → 9 | done | fix | browser survey |
| 4 | `replace-geo-turf` | Swap 2,209 lines of hand-rolled geometry for turf/d3<br>*Done when: the maps use turf or d3 for boxes, simplification, centres and bearings, geometry helpers nothing calls are gone, and the maps look the same. Unused map modules that only tests import wait on dead-routes.* · rounds 8 → 9 → 9 | done | replace | rosetta DECISIONS |
| 4 | `replace-search-fts5` | Global search: SQLite FTS5 + rapidfuzz instead of a linear scan<br>*Five rounds: 9, 4, 7, 8, 7. The last major (letters such as ł and đ) is fixed since, with a test; not judged again. Operator: accept? Accepted by the operator on 2026-12-28.* · rounds 9 → 4 → 7 → 8 → 7 | done | replace | rosetta DECISIONS |
| 4 | `replace-ts-acquisition` | Route the TS scraping client through the Python HTTP client<br>*Done when: no script holds its own Wikidata client; all seven send queries through the engine's HttpClient. Not tried against live Wikidata: this session's network refuses query.wikidata.org.* · rounds 9 → 9 | done | replace | rosetta DECISIONS |
| 4 | `replace-viz-colors` | One palette (d3-scale-chromatic) for 13 copied hashes and 1,154 hex literals<br>*Five rounds without two passes in a row. Left: one family, one colour in every view; one categorical palette. Being fixed; the operator decides whether to judge again. Accepted by the operator on 2026-12-28.* · rounds 6 → 7 → 9 → 7 → 6 | done | replace | rosetta DECISIONS |
| 4 | `replace-rdf-shacl` | RDF/SHACL prototype → rdflib + pySHACL<br>*Done when: rdflib reads the YAGO sample, the hand-written N-Triples and Turtle parsers are gone, and the pinned report does not change. pySHACL is not added: the prototype translates shapes into rules and never validates data with them.* · rounds 9 → 9 | done | replace | rosetta DECISIONS |
| 4 | `replace-workflow-dagster` | Evaluate Dagster for the STAGE_ORDER runner | parked | replace | rosetta DECISIONS |
| 4 | `fix-hypotheses-common-trait` | Hypotheses call everyday traits rare: 'voice' shared by seven music traditions scores 75% as a sign of common ancestry<br>*Done when: no lead rests on a record's own category, one shared trait never scores above a weak lead however many carry it, and the text claims no common ancestor.* · rounds 8 → 7 → 8 → 8 → 9 → 9 | done | fix | found on /hypotheses |
| 4 | `fix-anomalies-category` | /api/anomalies rests 36 of its 50 leads on a record's own category, and still offers deep shared ancestry<br>*Done when: no lead from the corpus rests on, or is scored up by, what a record is filed as; no text offers an ancestor as an explanation; both held by tests on the real corpus.* · rounds 6 → 7 → 9 → 9 | done | fix | critic, 25 Dec |
| 5 | `ui-design-system` | One design system: tokens, scholarly type, palette, dark mode everywhere, one map stack<br>*Five rounds without a pass (6, 7, 7, 7, 7), always preferred to the old. What is left: one frame for navigation (op-ui-scope), photographs and objects, facts that need Wikibase, one map standard. The operator decides.* · rounds 6 → 7 → 7 → 7 → 7 (target 9) | review | feature | backlog scan 2026-12-23 |
| 5 | `ui-atlas-home` | Atlas-first home: map plus time slider; consolidated navigation; lab screens separated<br>*Five rounds at 7 to 7.5 without passing, so by LOOP.md it is the operator's to judge. The new home was preferred to the old in every blind round. Gaps: areas with straight edges (data), living and extinct languages not told apart, many controls on a phone. Work on these goes on under ui-design-system.* · rounds 7 → 7 → 7 → 7 → 7 (target 9) | review | feature | PRD (time slider is the most-used control) |
| 5 | `ui-entity-pages` | Entity and culture profiles as the centrepiece: sources, confidence, licence tier on every claim<br>*Five rounds without a pass (6, 7, 7, 7, 7.5), always preferred to the old. What is left: Latin's area, which needs Wikibase, and what fills the side column. The operator decides.* · rounds 6 → 7 → 7 → 7 → 7.5 (target 9) | review | feature | backlog scan 2026-12-23 |
| 5 | `ui-viz-states` | Working visualisations, temporal animation, real loading/empty/error states<br>*Done when: every screen that reads from the service says so while it loads, says what could not be loaded and offers to ask again, says when there is nothing to show, and each is kept so by a test; the year can be played on the map, and the timelines and the network draw real data.* · rounds 5 → 5 → 4 → 8 (target 9) | in-progress | feature | backlog scan 2026-12-23 |
| 5 | `ui-responsive-a11y` | Responsive and mobile layout, WCAG pass, performance budget (2.7 MB bundle)<br>*Done when: no route scrolls sideways at 390; axe finds nothing serious on any route, light and dark; a first visit stays within a set weight, each kept so by a test. Pages now come one by one and answers are packed: the map's first visit went from about 18 MB to 2.7, a story's page from 830 KB to 360.* · rounds 5 → 7 → 5 → 5 (target 9) | in-progress | feature | rosetta gauntlet-loops/pinakes.md |
| 5 | `ui-screenshot-baselines` | Playwright screenshot baselines for every route and view, for blind A/B judging<br>*Five rounds: 5, 7, 9, 5, 7. The last major is fixed since and not judged again: pictures wait until nothing is loading. The baselines are taken and in use. The operator decides whether that will do.* · rounds 5 → 7 → 9 → 5 → 7 (target 9) | review | feature | backlog scan 2026-12-23 |
| 5 | `ui-atlas-wow` | Whole-app blind critic pass until the judge is wowed | todo | feature | owner request 2026-12-23 |
| 5 | `fix-third-party-script` | The client loads a script from replit.com on every page<br>*Done when: no page runs a script or fetches a font from another site, held by a browser test. Two critics running gave 9.* · rounds 3 → 6 → 9 → 9 | done | fix | found by pinakes-main |
| 5 | `fix-map-overlaps` | Map controls overlap each other at 1440 wide<br>*Done when: no control, panel or popup of the map covers another at 1440, 1100 or 390. Six rounds did not pass. The four faults of the last round (measuring panel growing past the map, filter bar over panel titles, Import and Key doing nothing while another panel is open) are fixed and held by browser tests, but no critic has judged the fix. Left: at 390 the open tools take five rows. Accepted by the operator on 2026-12-28.* · rounds 5 → 4 → 5 → 4 → 4 → 4 | done | fix | found by pinakes-main |
| 5 | `fix-route-drawer-over-popup` | Clicking a route opens a drawer on top of its own popup<br>*Done when: a route's popup and its details never lie over one another or under anything else. Six rounds, best 9, never twice running. The last round's faults (popup under the events list and under the Key) are fixed and held by browser tests at 1440 and 1100, but no critic has judged the fix. Accepted by the operator on 2026-12-28.* · rounds 9 → 8 → 9 → 7 → 9 → 5 | done | fix | found by pinakes-main |
| 5 | `ui-familyless-tree` | The language tree has no place for the 213 languages with no known family<br>*Passed twice in a row* · rounds 6 → 9 → 9 | done | feature | found by pinakes-main |
| 5 | `ui-correlation-narrow` | On a phone the correlation explorer's query cards overlap and its diagram is 100 px wide<br>*Done when: the page fits at 390, 1100 and 1440 with nothing overlapping. Six rounds: 9, 8, 8, 9, 8, 9. The last was clean over 270 pages, with one minor point (a suggested question wraps alone at 1440), but it is not two passes running. Accepted by the operator on 2026-12-28.* · rounds 9 → 8 → 8 → 9 → 8 → 9 | done | fix | critic round 2026-12-24 |
| 5 | `ui-timeline-labels` | Timeline and network: labels print over each other<br>*Done when: no two names overlap on the timeline or the network at any zoom, and the years stay in sight while the rows scroll.* · rounds 6 → 8 → 6 → 4 → 9 → 9 | done | ui | browser survey |
| 5 | `home-search-pages` | Give every kind of search result a page: music traditions, instruments, migration routes, dishes, architectural styles, kinship systems and foodway events have none<br>*Done when: every search result opens a page of its own, held by a test over the whole corpus. That has held since round three (test_every_record_can_be_found_and_a_doubled_one_once, test_every_word_the_search_finds_is_said_somewhere). Five rounds scored 4, 5, 6, 6, 6: each critic met the done-when and marked down how questions are read, which is wider than it. The six majors of the last round are fixed (bare kinds, what is X, god of war, a cut answer says so, when, where was silk invented) and have not been judged again. Accepted by the operator on 2026-12-28.* · rounds 4 → 5 → 6 → 6 → 6 | done | fix | ui-atlas-home, 2026-12-25 |
| 5 | `ui-one-shell` | One header and way home on every page; three pages called Explore get names that differ<br>*Done when: every public route has the same header and one h1, and passes axe with nothing serious at 390 and 1440 in both themes. Header built and pushed.* · rounds 6 → 8 → 7 → 5 | in-progress | feature | blind judges, 2026-12-25 |
| 5 | `ui-story-maps` | Stories: each step beside its map, places and languages by name<br>*Five rounds without a pass (6, 7, 7, 7, 8), always preferred to the old. What is left: pictures on the covers, and more room for the text on phones. The operator decides.* · rounds 6 → 7 → 7 → 7 → 8 | review | feature | blind judges, 2026-12-25 |
| 5 | `ui-plain-copy` | No file names, codes, field names or programmer's text on public pages<br>*Five rounds, best 7. The last critic's three majors are fixed since and not judged again: old words in the map's popups, the contacts key and the what-if tools, and the raw kinds on /advanced-tools. Open: names that come from the data itself, such as 'Eskimo' for three systems. The operator decides whether that will do.* · rounds 4 → 5 → 6 → 6 → 7 | review | feature | blind judges, 2026-12-25 |
| 5 | `ui-first-look` | Every tool opens with a result to look at: samples, readable defaults, results before settings<br>*Five rounds: 6, 7, 7, 9, 8. The last major is fixed since and not judged again: the scraper page now opens on the languages with words. Open: Connections at 390 shows only its list. The operator decides whether that will do.* · rounds 6 → 7 → 7 → 9 → 8 | review | feature | blind judges, 2026-12-25 |
| 5 | `map-one-preview` | Give every map layer the one record preview instead of a popup of its own<br>*Done when: a click on any mark that has a record opens that record beside the map, on every layer, and no layer writes a popup of its own for one. Routes keep theirs, which holds the height profile; contacts, objects and gene links have no record to open.* · rounds 5 → 4 → 6 | in-progress | fix | found by pinakes-main |
| 6 | `lineage-dag-growth` | Reach 100 cross-domain lineage edges (0 today) | todo | feature | ROADMAP 119 |
| 6 | `living-dataset` | Scheduled ingestion and the annual DOI release<br>*Done when: a file's age is that of the newest source read for it, a file with no dates says so, licences are counted from the rows, and an unreleased dataset says nothing is released.* · rounds 4 → 9 → 9 | done | feature | ROADMAP Ongoing |
| 6 | `adapters-getty-lexibank` | Getty AAT/TGN/ULAN and Lexibank/ABVD ingest adapters | todo | feature | ROADMAP wishlist |
| 6 | `distance-depth` | Linguistic distance: LexStat cognates, alignment, borrowing filter, significance<br>*Done when: for any two of the 108 languages with a word list, the page shows how many words are likely of one origin, how many chance would give, which sounds answer to which and the words aligned; whether the basic or the easily borrowed words lead; and tests hold it to known kin, known neighbors and pairs with nothing in common. Built and in use; no critic yet.* | in-progress | feature | LINGUISTIC_DISTANCE_FEATURE.md |
| 6 | `public-launch` | Performance and SEO, onboarding, a full WCAG audit<br>*Waits on op-public-hosting* | todo | feature | PRD §17 |
| 6 | `neurosymbolic-phases` | Eval harness, Wikidata scale, rules layer, GraphRAG, Scallop pilot | parked | feature | NEUROSYMBOLIC_ROADMAP |
| 6 | `competitor-retriage` | Re-read Wikibase, FactGrid, Lingua Libre, enslaved.org (last read 2026-08-13) | todo | fix | rosetta COMPETITORS |
| 6 | `translate-interface` | Translate the interface: whole screens in Spanish and Arabic, with the page turned for Arabic | todo | feature | review of ui-responsive-a11y |

</details>

*Loops: update `.github/roadmap/roadmap.json` with `node scripts/roadmap-tracker.mjs set|round|loop …`, re-render, and commit the state, the SVGs and this README together. `--check` fails when this section is stale.*
<!-- roadmap:end -->


The same graph makes pinakes the ecosystem's **canonical knowledge authority**: the
citable, provenance-carrying corpus that fabric peers ground against and that **lugh**
trains on (shared `cs:` id-space), published as a koine **KCB provider** with MCP/A2A
fronts and KINP identity. Vision, current state, and the full milestones program are in
[`ROADMAP.md`](./ROADMAP.md).

**One Python service + one React client.** A FastAPI backend
([`services/api/`](./services/api/)) serves the whole `/api` surface *and* the built
React/Vite client ([`web/`](./web/)) from a single process, for exploring language,
culture, and deep history through interactive visualizations. Storage is **TSV-first** —
`data/source/lexicons/*.tsv` is the source of truth (loaded by
`pinakes.lexicons.storage`); there is no Postgres/Drizzle in the live path.

The TypeScript/Express backend this replaced was deleted in the final cutover
(`tasks/chief/completed/80-cutover.json`; docs/archive/UNIFIED-PROJECT-PLAN.md §7 Phase 4) after all 306
of its routes were ported — `contracts/parity/` is the frozen baseline the service is
still graded against. The TypeScript that remains is the client, the cross-cutting
contracts ([`contracts/`](./contracts/)) and the repo tooling ([`scripts/`](./scripts/)).

pinakes also consumes a **shared pinakes-engine graph** (Neo4j + Datalog) for
cross-domain correlation; the CPU-domain compute (linguistic distance, etymology) lives
in the service beside it. The engine is **imported in-process** — there is no sidecar HTTP
hop on the live path — and is **first-party pinakes code** at
[`engine/`](./engine/) — formerly vendored under `packages/culture-scrape/`, relocated into
pinakes proper and renamed to the `pinakes_engine` package. Canonical **format
rendering** — Neo4j/Prolog/Soufflé/ProbLog/TSV — is delegated to the embedded agora
translation engine (`agora:60-translation-engine-rust`) rather than hand-written here; see
[`docs/archive/REMOVED_FEATURES.md`](./docs/archive/REMOVED_FEATURES.md) for the retirement and what
remains in Python.

## Quickstart

```bash
npm install                   # the client + the repo tooling
uv sync --all-packages        # the Python service + the engine (one root .venv)
cp .env.example .env          # fill in API keys / graph config as needed

npm run build && npm start    # build the client, then serve everything from one
                              # process (`python -m pinakes`, $PORT default 3050)
npm run dev                   # client-only Vite dev server with HMR; proxies /api to
                              # a service started separately with `npm start`
npm run dev:full              # bring up Neo4j + load the canonical export into it,
                              # build the client, then `npm start` (needs Docker for
                              # the graph half; PINAKES_SKIP_GRAPH=1 skips it)

npm run shots                 # photograph every screen at three sizes, light and dark, into
                              # build/shots/now (needs `npx playwright install chromium` once)
npm run check                 # typecheck the client + contracts (tsc -p web/tsconfig.json)
npm run check:scripts         # typecheck scripts/ (its own tsconfig)
npm test                      # the full vitest suite
npm test -- <path>            # tests, scoped to what you changed

uv run --all-packages pytest engine/tests        # the engine suite
uv run --all-packages pytest services/api/tests  # the service suite
```

`.chief/verify.sh` runs exactly the checks a given diff needs and is the merge gate;
`CHIEF_VERIFY_DRY_RUN=1 .chief/verify.sh` prints the plan without running it.

The app runs fully **without** the graph stack — graph-dependent UI simply disables with a
tooltip. See the runbook below to enable it.

**Engine-container status.** *(Corrected 2026-09-03 — this section used to describe the
`/api/graph/*` routes as sidecar-backed and therefore degraded. They are not: the engine is
imported **in-process**, so search / metrics / datalog / cypher answer from this process with
no second service running.)*

The `pinakes_engine` **Docker image** ([`infra/engine.Dockerfile`](./infra/engine.Dockerfile),
`npm run sidecar:up`) is the engine's standalone explorer. Nothing on the app path depends on
it — `npm run graph:up` / `dev:full` bring up **Neo4j only**, which is the whole graph
dependency. The explorer also runs outside Docker: `cd engine && uv sync --all-extras && uv run pinakes_engine
serve <corpus> --port 8800`. Nothing in this repo dials that port.

## Documentation

- **Roadmap** — [`ROADMAP.md`](./ROADMAP.md): vision & scope, current state (corpus
  coverage, fabric caveats), and the single consolidated milestones list — shipped,
  in-progress, and the mined Phases A–C.
- **Graph integration & runbook** — [`docs/explanation/engine-integration.md`](./docs/explanation/engine-integration.md):
  architecture, the `/api/graph/*` route catalog and degradation contract (§10b), and the
  app-side **run / deploy / extend** runbook incl. env vars, `dev:full`, docker-compose, and
  production notes (§10c).
- **Canonical data contract** — [`docs/reference/canonical-schema.md`](./docs/reference/canonical-schema.md):
  node/edge schema, per-lexicon mapping, export/reconcile/write-back/QA tooling.
- **Autonomous iteration** — this repo drives on **Chief**: `.chief/config`,
  `.chief/verify.sh` (the merge gate), `.chief/agent-context.md`, and tasklists under
  `tasks/chief/` (finished ones in `tasks/chief/completed/`). Its predecessor, the Ralph loop,
  is recorded in [`docs/archive/ralph-workflow.md`](./docs/archive/ralph-workflow.md) —
  **superseded**: its PRD library `tasks/ralph/` no longer exists, though `scripts/ralph/` does.
- **Self-describing koine participant** —
  [`docs/reference/self-describing-participant.md`](./docs/reference/self-describing-participant.md): the four facets
  Pinakes owns in-repo — its namespace and minting authority, its capability manifest, its
  egress/dialect policy, and its public bridge mappings — where each lives, and why Pinakes
  needs only **koine** (the spec) and **agora** (the runtime) to join the fabric.
- **Capability bus (KCB) + the KFT `finetune` provider** —
  [`docs/reference/capability-bus.md`](./docs/reference/capability-bus.md): the manifest Pinakes publishes, its
  MCP/A2A fronts, and the **specialized, local-only** fine-tuning provider. Its trainer is
  **no longer in this repo**: the `ml/` workspace was extracted into the private **`lugh`**
  repo as `lugh:agent:finetune` ([`docs/explanation/LUGH-EXTRACTION-PLAN.md`](./docs/explanation/LUGH-EXTRACTION-PLAN.md)),
  and since the cutover deleted the app-side dispatch wrapper, a KFT job is run against
  lugh directly (`uv run --project $LUGH_ROOT pinakes-train-slm --kft-job <manifest>`);
  Pinakes still *advertises* and describes the capability on its MCP/A2A fronts.
  Fine-tuning is deliberately multi-provider (KFT §9/FT-K), and **two sibling
  legs are NOT built in this repo**: the *general*, cloud-capable trainer
  (`agora:90-finetune-trainer`) and the KCB client that calls both
  (`cuneiform:90-finetune-client`, replacing its `Runner::Stub`). Program map:
  `koine/tasks/chief/README.md`, Tranche D.
- **Data/correlation engine** — [`engine/README.md`](./engine/README.md)
  (Python ≥3.11; own `mypy`/`pytest`/`ruff` toolchain).

Nearby `CLAUDE.md` files (`services/api/`, `scripts/`, `contracts/`) hold
directory-specific conventions.
