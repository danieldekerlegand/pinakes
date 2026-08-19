# `contracts/wikibase-queries/` — the committed SPARQL fixtures

Three queries the `contracts/wikibase-mapping.json` design has to be able to answer, held
as files rather than as strings built inside a script, so the design and the thing that
proves it cannot drift and so chief/121 US-3 can run the *same text* against the live
assessment stack from chief/120.

| Query | Answers |
|---|---|
| `entity-by-identity.rq` | csid → entity, and QID+class → entity. Both branches must return the one entity — the round-trip claim, as SPARQL. |
| `permissive-core-statements.rq` | exactly the redistributable statements (`licenceModel.partitions.permissive-core`). |
| `restricted-statements.rq` | exactly the share-alike / non-commercial statements (`licenceModel.partitions.restricted`), excluding any rescued by a freer second reference. |

## Placeholders

A deployment mints its own `P<n>` / `Q<n>`, so the files are **templates**, not runnable
text. Three placeholder forms, substituted by `renderWikibaseQuery` in
[`scripts/wikibase-roundtrip.ts`](../../scripts/wikibase-roundtrip.ts):

| Form | Becomes |
|---|---|
| `{{PREFIXES}}` | the `PREFIX` block rooted on the deployment's concept URI (the same one `prefixes()` in `infra/wikibase-statement-model.py` emits) |
| `{{P:<property-key>}}` | the `P<n>` the bootstrap assigned to that registry key |
| `{{Q:<group>:<key>}}` | the `Q<n>` the bootstrap assigned to that item class |
| `{{V:<name>}}` | a caller-supplied binding (a csid, a QID, a class id) |

Every `{{P:…}}` and `{{Q:…}}` must resolve against the mapping's property registry and
item-class groups; `scripts/wikibase-roundtrip.test.ts` fails on one that does not, which
is what keeps a renamed property from leaving a dead query behind.

The RDF these queries assume is the projection in `infra/wikibase_rdf.py` — statement
nodes are **not** typed, so a statement is matched by `wikibase:rank` and
`prov:wasDerivedFrom`, never by `a wikibase:Statement`.
