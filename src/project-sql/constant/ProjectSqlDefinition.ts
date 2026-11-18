/** Disposable materialized projections: JSON remains complete; scalar columns make common joins cheap. */
export const ProjectSqlDefinition = {
	bootstrap: `
CREATE TABLE project(project_id TEXT PRIMARY KEY, revision INTEGER, config_json TEXT);
CREATE TABLE graph_nodes(id TEXT PRIMARY KEY, kind TEXT, title TEXT, missing INTEGER, source_json TEXT, json TEXT);
CREATE TABLE graph_operations(id TEXT PRIMARY KEY, owner_id TEXT, kind TEXT, line_uid INTEGER, production_uid INTEGER, use_type TEXT, source_json TEXT, json TEXT);
CREATE TABLE graph_edges(id TEXT PRIMARY KEY, from_id TEXT, to_id TEXT, kind TEXT, operation_id TEXT, set_id TEXT, roll_id TEXT, source_json TEXT, json TEXT);
`,
	materialize: `
CREATE TABLE items AS SELECT
 json_extract(i.value,'$.uid') AS uid, json_extract(i.value,'$.title') AS title,
 json_extract(i.value,'$.description') AS description, json_extract(i.value,'$.keywords') AS keywords,
 json_extract(i.value,'$.ui') AS ui, json_extract(i.value,'$.trigger') AS trigger,
 i.value AS json
 FROM project p, json_each(p.config_json,'$.items') i;
CREATE UNIQUE INDEX items_uid ON items(uid);
CREATE TABLE groups AS SELECT json_extract(g.value,'$.uid') AS uid,
 json_extract(g.value,'$.title') AS title, g.key AS group_index,
 json_array('groups',g.key) AS source_json, g.value AS json
 FROM project p,json_each(p.config_json,'$.groups') g;
CREATE UNIQUE INDEX groups_uid ON groups(uid);
CREATE TABLE item_groups AS SELECT i.uid AS item_uid, g.value AS group_uid,
 g.key AS membership_index, json_array('items',i.uid,'groups',g.key) AS source_json
 FROM items i,json_each(i.json,'$.groups') g;
CREATE UNIQUE INDEX item_groups_membership ON item_groups(item_uid,group_uid);
CREATE INDEX item_groups_group ON item_groups(group_uid);
CREATE TABLE spaces AS SELECT json_extract(s.value,'$.uid') AS uid, s.key AS space_index,
 json_extract(s.value,'$.title') AS title, json_extract(s.value,'$.width') AS width,
 json_extract(s.value,'$.height') AS height, json_extract(s.value,'$.atmosphereUid') AS atmosphere_uid, s.value AS json
 FROM project p, json_each(p.config_json,'$.spaces') s;
CREATE UNIQUE INDEX spaces_uid ON spaces(uid);
CREATE TABLE behavior_owners AS SELECT 'item:'||i.uid AS owner_id, i.uid AS owner_item_uid,
 json_array('items',i.uid) AS source_json, i.json FROM items i;
CREATE UNIQUE INDEX behavior_owners_id ON behavior_owners(owner_id);
CREATE TABLE intervals AS SELECT i.owner_id,i.owner_item_uid,t.key AS interval_index,
 json_extract(t.value,'$.uid') AS uid,json_extract(t.value,'$.intervalMs') AS interval_ms,
 json_extract(t.value,'$.type') AS action_type,
 json_extract(t.value,'$.available') AS available_condition_uid,
 json_insert(i.source_json,'$[#]','interval','$[#]',t.key) AS source_json,t.value AS json
 FROM behavior_owners i,json_each(i.json,'$.interval') t;
CREATE UNIQUE INDEX intervals_owner_uid ON intervals(owner_id,uid);
-- Recipe scalar columns retain their authored value types without an added text affinity.
CREATE TABLE lines(item_uid,owner_id,line_index,production_uid,source_json,uid,title,outcome_form,json);
INSERT INTO lines SELECT i.owner_item_uid,i.owner_id,json_extract(o.source_json,'$[#-1]'),
 CASE WHEN o.use_type='production' THEN o.line_uid END,o.source_json,
 o.line_uid,json_extract(o.json,'$.data.title'),json_extract(o.json,'$.data.outcome.type'),json_extract(o.json,'$.data')
 FROM graph_operations o JOIN behavior_owners i ON i.owner_id=o.owner_id WHERE o.kind='line';
CREATE UNIQUE INDEX lines_uid ON lines(uid);
CREATE INDEX lines_owner ON lines(item_uid);
CREATE TABLE line_uses AS SELECT o.id AS operation_id,o.owner_id,b.owner_item_uid,o.line_uid,o.production_uid,o.use_type,
 json_extract(o.json,'$.data.uid') AS source_uid,
 json_extract(o.json,'$.data.artwork') AS artwork_uid,
 json_extract(o.json,'$.data.runtimeMs') AS runtime_ms,
 json_extract(o.json,'$.data.visible') AS visible_condition_uid,
 json_extract(o.json,'$.data.runWhile') AS run_while_condition_uid,
 json_extract(o.json,'$.data.available') AS available_condition_uid,
 json_extract(o.json,'$.source') AS source_json,
 json_extract(o.json,'$.data') AS json
 FROM graph_operations o JOIN behavior_owners b ON b.owner_id=o.owner_id WHERE o.production_uid IS NOT NULL;
CREATE INDEX line_uses_line ON line_uses(line_uid);
CREATE TABLE line_use_subjects AS SELECT o.id AS operation_id, s.value AS subject_item_uid
 FROM graph_operations o,json_each(o.json,'$.selfItemUids') s WHERE o.kind='line';
CREATE UNIQUE INDEX line_use_subjects_uid ON line_use_subjects(operation_id,subject_item_uid);
CREATE TABLE line_inputs AS SELECT l.uid AS line_uid, i.key AS input_index,
 l.item_uid AS owner_item_uid, l.owner_id, json_extract(i.value,'$.type') AS type,
 json_extract(i.value,'$.query.selector.type') AS selector_type,
 json_extract(i.value,'$.query.selector.itemUid') AS item_uid,
 json_extract(i.value,'$.query.selector.groupUid') AS group_uid,
 json_extract(i.value,'$.query.distance') AS distance,
 json_extract(i.value,'$.quantity') AS quantity, i.value AS json
 FROM lines l, json_each(l.json,'$.input') i;
CREATE INDEX line_inputs_line ON line_inputs(line_uid);
CREATE INDEX line_inputs_item ON line_inputs(item_uid);
CREATE TABLE interactions AS SELECT i.uid AS item_uid, m.key AS interaction_index,
 json_extract(m.value,'$.uid') AS uid, json_extract(m.value,'$.on') AS interaction_on,
 json_extract(m.value,'$.selector.type') AS selector_type,
 json_extract(m.value,'$.selector.itemUid') AS selector_item_uid,
 json_extract(m.value,'$.selector.groupUid') AS selector_group_uid,
 json_array('items',i.uid,'interactions',m.key) AS source_json, m.value AS json
 FROM items i, json_each(i.json,'$.interactions') m;
CREATE UNIQUE INDEX interactions_owner_uid ON interactions(item_uid,uid);
CREATE TABLE outcome_sets AS WITH plans AS (
 SELECT o.id,o.owner_id,b.owner_item_uid,CASE o.kind WHEN 'line' THEN json_extract(o.json,'$.data.outcome')
 ELSE json_extract(o.json,'$.data') END AS plan
 FROM graph_operations o JOIN behavior_owners b ON b.owner_id=o.owner_id WHERE o.kind IN ('line','interval','interaction-branch')
)
 SELECT o.id AS operation_id,o.owner_item_uid,o.owner_id, json_extract(o.plan,'$.type') AS outcome_form, s.key AS set_index,
 json_extract(s.value,'$.weight') AS weight,
 json_extract(s.value,'$.available') AS available_condition_uid, s.value AS json
 FROM plans o, json_each(CASE json_extract(o.plan,'$.type') WHEN 'roll' THEN json_array(json_set(json_remove(o.plan,'$.available','$.intervalMs','$.uid'),'$.weight',1)) WHEN 'roll-set' THEN json_extract(o.plan,'$.sets') END) s;
CREATE TABLE outcome_rolls AS SELECT s.operation_id, s.owner_item_uid, s.owner_id, s.outcome_form, s.set_index, r.key AS roll_index,
 json_extract(r.value,'$.chance') AS chance, r.value AS json
 FROM outcome_sets s, json_each(s.json,'$.roll') r;
CREATE TABLE outcomes AS WITH outcome_groups AS (
 SELECT r.operation_id,r.owner_item_uid,r.owner_id,r.outcome_form,r.set_index,r.roll_index,r.json FROM outcome_rolls r
 UNION ALL
 SELECT s.operation_id,s.owner_item_uid,s.owner_id,s.outcome_form,s.set_index,NULL,s.json FROM outcome_sets s WHERE json_extract(s.json,'$.type')='sequence'
 UNION ALL
 SELECT o.id,b.owner_item_uid,
 o.owner_id,'sequence',NULL,NULL,
 CASE WHEN o.kind='line' THEN json_extract(o.json,'$.data.outcome') ELSE json_extract(o.json,'$.data') END
 FROM graph_operations o JOIN behavior_owners b ON b.owner_id=o.owner_id WHERE (o.kind IN ('interval','interaction-branch') AND json_extract(o.json,'$.data.type')='sequence')
 OR (o.kind='line' AND json_extract(o.json,'$.data.outcome.type')='sequence')
) SELECT r.operation_id, r.owner_item_uid, r.owner_id, r.outcome_form, r.set_index, r.roll_index, o.key AS outcome_index,
 json_extract(o.value,'$.time') AS game_time, json_extract(o.value,'$.atmosphereUid') AS atmosphere_uid,
 json_extract(o.value,'$.type') AS type, json_extract(o.value,'$.subject') AS subject, json_extract(o.value,'$.itemUid') AS item_uid,
 json_extract(o.value,'$.placement') AS placement, json_extract(o.value,'$.destination') AS destination_json,
 json_extract(o.value,'$.quantity.min') AS quantity_min, json_extract(o.value,'$.quantity.max') AS quantity_max,
 CASE WHEN json_extract(o.value,'$.type')='move' THEN json_extract(o.value,'$.target.type') END AS move_selector_type,
 CASE WHEN json_extract(o.value,'$.type')='move' THEN json_extract(o.value,'$.target.itemUid') END AS move_item_uid,
 CASE WHEN json_extract(o.value,'$.type')='move' THEN json_extract(o.value,'$.target.groupUid') END AS move_group_uid,
 json_extract(o.value,'$.productionUid') AS production_uid,
 CASE WHEN json_extract(o.value,'$.type')='order' THEN json_extract(o.value,'$.target.itemUid') END AS order_owner_item_uid,
 CASE WHEN json_extract(o.value,'$.type')='order' THEN json_extract(o.value,'$.target.type') END AS order_target_type,
 CASE WHEN json_extract(o.value,'$.type')='order' THEN json_extract(o.value,'$.target.distance') END AS order_distance,
 json_extract(o.value,'$.counterUid') AS counter_uid,
 json_extract(o.value,'$.delta') AS counter_delta,
 CASE WHEN json_extract(o.value,'$.type')='item' THEN json_extract(o.value,'$.target.type') END AS drop_target_type,
 CASE WHEN json_extract(o.value,'$.type')='item' THEN json_extract(o.value,'$.target.spaceUid') END AS drop_target_space_uid,
 CASE WHEN json_extract(o.value,'$.target.type')='position' THEN json_extract(o.value,'$.target.x') END AS drop_target_x,
 CASE WHEN json_extract(o.value,'$.target.type')='position' THEN json_extract(o.value,'$.target.y') END AS drop_target_y,
 json_extract(o.value,'$.available') AS available_condition_uid,
 o.value AS json
 FROM outcome_groups r, json_each(r.json,'$.outcome') o;
CREATE INDEX outcomes_item ON outcomes(item_uid);
CREATE INDEX outcomes_operation ON outcomes(operation_id,set_index,roll_index);
CREATE TABLE space_items AS SELECT s.uid AS space_uid, b.key AS placement_index,
 json_extract(b.value,'$.itemUid') AS item_uid,
 json_extract(b.value,'$.x') AS x, json_extract(b.value,'$.y') AS y, b.value AS json
 FROM spaces s, json_each(s.json,'$.board') b;
CREATE INDEX space_items_item ON space_items(item_uid);
CREATE TABLE conditions AS SELECT i.owner_item_uid, i.owner_id, j.key AS condition_index,
 json_extract(j.value,'$.uid') AS uid, json_extract(j.value,'$.title') AS title,
 json_insert(i.source_json,'$[#]','conditions','$[#]',j.key) AS source_json, j.value AS json
 FROM behavior_owners i,json_each(i.json,'$.conditions') j;
CREATE UNIQUE INDEX conditions_owner_uid ON conditions(owner_id,uid);
CREATE TABLE condition_nodes AS
 WITH RECURSIVE nodes(owner_item_uid,owner_id,condition_uid,parent_uid,node_index,source_json,json) AS (
  SELECT c.owner_item_uid,c.owner_id,c.uid,NULL,0,
   json_insert(c.source_json,'$[#]','root'),json_extract(c.json,'$.root')
  FROM conditions c
  UNION ALL
  SELECT n.owner_item_uid,n.owner_id,n.condition_uid,json_extract(n.json,'$.uid'),j.key,
   json_insert(n.source_json,'$[#]','children','$[#]',j.key),j.value
  FROM nodes n,json_each(n.json,'$.children') j
 ) SELECT * FROM nodes;
CREATE TABLE rule_sets AS SELECT n.owner_item_uid,n.owner_id,n.condition_uid,n.node_index AS rule_set_index,
 json_extract(n.json,'$.uid') AS uid,json_extract(n.json,'$.title') AS title,coalesce(json_extract(n.json,'$.not'),0) AS negated,
 json_extract(n.json,'$.operator') AS operator,n.parent_uid,n.source_json,n.json
 FROM condition_nodes n WHERE json_extract(n.json,'$.type')='group';
CREATE UNIQUE INDEX rule_sets_owner_uid ON rule_sets(owner_id,uid);
CREATE TABLE counters AS SELECT j.key AS counter_index,
 json_extract(j.value,'$.uid') AS uid, json_extract(j.value,'$.title') AS title,
 json_array('counters',j.key) AS source_json, j.value AS json
 FROM project p,json_each(p.config_json,'$.counters') j;
CREATE UNIQUE INDEX counters_uid ON counters(uid);
CREATE TABLE initial_counters AS SELECT i.uid AS owner_item_uid,j.key AS counter_index,
 json_extract(j.value,'$.uid') AS counter_uid,json_extract(j.value,'$.initial') AS initial_value,
 json_extract(j.value,'$.min') AS minimum,json_extract(j.value,'$.max') AS maximum,
 json_array('items',i.uid,'counters',j.key) AS source_json,j.value AS json
 FROM items i,json_each(i.json,'$.counters') j;
CREATE UNIQUE INDEX initial_counters_owner_uid ON initial_counters(owner_item_uid,counter_uid);
CREATE TABLE counter_rules AS SELECT r.owner_item_uid, r.owner_id, r.condition_uid, r.parent_uid AS rule_set_uid, r.node_index AS rule_index,
 json_extract(r.json,'$.type') AS type,
 json_extract(r.json,'$.counterUid') AS counter_uid,
 json_extract(r.json,'$.min') AS minimum, json_extract(r.json,'$.max') AS maximum,
 json_extract(r.json,'$.minInclusive') AS minimum_inclusive, json_extract(r.json,'$.maxInclusive') AS maximum_inclusive,
 json_extract(r.json,'$.not') AS is_negated,
 r.source_json, r.json AS json
 FROM condition_nodes r WHERE json_extract(r.json,'$.type') IN ('counter','has-counter');
CREATE TABLE materials AS SELECT json_extract(j.value,'$.uid') AS uid, json_extract(j.value,'$.title') AS title, j.value AS json
 FROM project p,json_each(p.config_json,'$.materials') j;
CREATE TABLE atmospheres AS SELECT json_extract(j.value,'$.uid') AS uid, json_extract(j.value,'$.title') AS title, j.value AS json
 FROM project p,json_each(p.config_json,'$.atmospheres') j;
CREATE INDEX graph_edges_from ON graph_edges(from_id,kind);
CREATE INDEX graph_edges_to ON graph_edges(to_id,kind);
CREATE INDEX graph_edges_operation ON graph_edges(operation_id);
CREATE INDEX graph_operations_owner ON graph_operations(owner_id,kind);
`,
	tables: {
		project:
			"Exactly one accepted snapshot. project_id + revision identify content; config_json is the entire canonical GameConfig, including translations, start, playlists, cursors and resource assignments.",
		items: "One Item definition. uid is an authored definition UID, never a live instance ID. Optional capabilities yield NULL scalar columns.",
		groups: "One project Group identity and readable title, including empty Groups. uid is stable; membership exists only on Item definitions. group_index/source_json retain its authored catalogue path.",
		item_groups:
			"One authored Item-definition membership, keyed by (item_uid,group_uid). group_uid references groups.uid. The Group title is presentation, never identity. membership_index/source_json retain the exact authored occurrence. Join Group selectors to group_uid to inspect concrete definition members; no runtime instances or availability are projected.",
		behavior_owners:
			"One authored Item definition owning local behavior. owner_id is the exact namespaced graph node; owner_item_uid identifies the authored Item. source_json is the exact canonical owner path. Join shared local logic on owner_id plus local UID; no runtime owner or execution is projected.",
		lines: "One recipe embedded in Production. uid is project-unique; item_uid joins items.uid and production_uid is the exact Production UID. source_json identifies the actual nested body; owner_id qualifies its local Conditions. Execution availability and duration live in line_uses.",
		line_uses:
			"One exact Production execution. line_uid -> lines.uid; operation_id -> graph_operations.id. owner_item_uid -> items.uid qualifies its local gates. source_uid is the Production UID. runtime_ms preserves fixed duration, available_condition_uid gates start only; run_while_condition_uid gates start and continuation. visible_condition_uid independently controls presentation. All Condition joins require owner_id plus local UID.",
		intervals:
			"One periodic action per authored Item, keyed by (owner_id,uid). interval_index is authored execution order; interval_ms is its period. source_json includes that array index. Each plan joins graph_operations(kind=interval, data.uid) on its exact owner and UID. An unavailable or blocked attempt waits until the next pulse. No runtime phase is projected.",
		line_use_subjects:
			"One statically known possible Self definition per Line operation. Join on operation_id; subject_item_uid joins initial_counters.owner_item_uid for initial equipment; counter_uid joins counters.uid for project identity. Direct interaction branches expose Self through graph_operations.json selfItemUids. This projects authored possibilities, not runtime eligibility. Ordinary consumers bind their owner; counterparty branches expand their Item/Group/Any selector. Conditions still belong to owner_item_uid.",
		line_inputs:
			"owner_id qualifies the exact authored Item; owner_item_uid identifies the authored Item. One authored input per Line definition, keyed by (line_uid,input_index). line_uid -> lines.uid; owner_id is the exact authored Line owner. type is materials. Material selector_type='item' uses item_uid -> items.uid; selector_type='group' uses group_uid -> item_groups.group_uid and leaves item_uid NULL. selector_type='any' leaves both item_uid and group_uid NULL. This row is not multiplied by selector expansion; graph_edges line-material expands concrete members with the original selector provenance. Materials retain distance and exact positive quantity; every material input consumes Board identities. Reusable tools are ordinary Condition references in Available or Run while, never material rows or claims. Repeated inputs stay separate. Join line_uses explicitly to count uses.",
		interactions:
			"One atomic Apply/Receive header keyed by (item_uid,uid), with interaction_index retaining authored priority. interaction_on is apply or receive. First matching Apply on the source precedes first matching Receive on the target; selected rejection never retries. The definition owner applies Outcomes first: dragged for Apply, target for Receive. selector_type is item, group or any; selector_item_uid and selector_group_uid are NULL for any. Each configured branch owns direct Outcomes in a graph_operations row with kind='interaction-branch'. Join a direct branch by graph_operations.owner_id='item:'||interactions.item_uid and json_extract(graph_operations.json,'$.interaction.uid')=interactions.uid. The row's branch selects dragged or receiver, and outcomes.operation_id joins graph_operations.id.",
		outcome_sets:
			"owner_id qualifies Item-local gates; owner_item_uid identifies the authored Item. One alternative set per graph operation, keyed by (operation_id,set_index). Sequence roots have no set row. A direct timer or interaction branch can gate its sequence in graph_operations.json data.available. A direct Rolls plan uses implicit set_index 0 with weight 1. json.type distinguishes sequence from roll payloads within a weighted set. operation_id -> graph_operations.id. weight is an authored relative weight, never a normalized probability. Sets are alternatives, not cumulative outputs. owner_id qualifies their optional available reference into conditions.",
		outcome_rolls:
			"outcome_form preserves the authored root (sequence, roll or roll-set); roll has no authored sets, represented here by implicit set_index 0 and weight 1. Direct sequence roots and weighted sequence sets have no roll row. One roll in a set, keyed by (operation_id,set_index,roll_index); join outcome_sets on BOTH operation_id and set_index. Every roll in the selected set is attempted. chance is the shared probability from 0 to 1; 1 always passes without a random draw.",
		outcomes:
			"owner_id qualifies Item-local gates; owner_item_uid identifies the authored Item. One leaf occurrence, keyed by (operation_id,set_index,roll_index,outcome_index). A direct sequence root has NULL set_index and roll_index; a weighted sequence has its authored set_index and NULL roll_index. Only real rolls join outcome_rolls on ALL three parent keys. Sequence leaves are direct authored outcomes, never synthetic rolls. item_uid -> items.uid when present. Each Line is projected through its owning execution. Direct timers use owner-qualified operations. Self is owner_item_uid for a direct Item timer. A direct interaction branch lists its possible Self Item UIDs in graph_operations.json selfItemUids. Zero chance/quantity and disabled guards remain authored facts. quantity_min/max are authored output bounds, never expected yields. Unconditional leaves have NULL available_condition_uid. A conditional leaf retains its exact authored available Condition reference, qualified by owner_id; no Constant references are invented. item_uid is the separate output target. game_time is the absolute world-time assignment in game minutes [0,1440) for type=time; NULL for other types, never a duration or evaluated runtime clock. Order uses production_uid plus order_owner_item_uid for a query target; Self leaves its target owner column NULL. Resolve Self with the authored subject for the owning operation. order_target_type and order_distance retain selection scope. Join line_uses with use_type=production, owner_item_uid=order_owner_item_uid and source_uid=production_uid; the referenced Line UID alone is insufficient. Order is one immediate Production start attempt, never an authored Item output. Counter mutations expose signed counter_delta and always change exact Self. counter_uid joins counters.uid. Counter-transfer leaves use the same identity column with type=counter-transfer and NULL counter_delta; their target is the exact Replace successor within that plan. Positioned Item Drop exposes drop_target_type=position, drop_target_space_uid and drop_target_x/drop_target_y for its exact global Board address. Move belongs only to Production or Interval operations, never an interaction branch. It uses move_selector_type, move_item_uid and move_group_uid for its direct optional target; NULL selector means Wander. Resolve Self independently of the optional target. Some Outcome types have no item_uid or quantity bounds; inspect json.",
		spaces: "One Space definition, uid -> authored destinations; atmosphere_uid -> atmospheres.uid. No executable Space operations or live room instances.",
		space_items:
			"One initial placement, keyed by (space_uid,placement_index). space_uid -> spaces.uid; item_uid -> items.uid. x/y are zero-based authored coordinates. Counts are placements, not production.",
		condition_nodes:
			"One ordered tree node. Join its Condition on (owner_id,condition_uid); parent_uid identifies the immediate group and is NULL at the root. source_json retains each exact authored path.",
		rule_sets:
			"One embedded AND or OR group, keyed by (owner_id,uid); UIDs remain unique across all groups of that Item. condition_uid joins its parent Condition on the SAME owner_id. negated reverses the whole group result after primitive NOT. owner_item_uid identifies the authored Item. parent_uid is NULL at the root; source_json is its exact authored path and json.children retains its ordered nodes.",
		conditions:
			"One Item-local Condition, keyed by (owner_id,uid); owner_item_uid identifies the authored Item. Join every gate using BOTH owner_id and condition UID. json.root contains the complete tree; source_json preserves its exact authored position.",
		counters:
			"One project catalogue identity, keyed by uid. title is its translatable English Name; names need not be unique. No values or bounds exist in the catalogue. Join initial_counters.counter_uid, counter_rules.counter_uid or outcomes.counter_uid to uid. Graph node id is counter:<uid>.",
		initial_counters:
			"One initial Counter assignment per Item, keyed by (owner_item_uid,counter_uid). initial_value/minimum/maximum describe fresh creation only; they do not constrain inherited live Counter receipts. At least one fixed bound exists. No Runtime values or effective live bounds are projected.",
		counter_rules:
			"One catalogue Counter predicate per authored occurrence. type distinguishes counter (numeric comparison) from has-counter (presence). counter_uid joins counters.uid independently of Item initial equipment. The enclosing Condition resolves on (owner_id,condition_uid); rule_set_uid is NULL for a primitive root. Each rule-counter graph edge targets one global counter:<uid> node, including dormant Conditions. minimum/maximum and inclusivity are NULL for presence tests. Numeric absence disables the complete Condition before boolean evaluation; presence itself remains an ordinary boolean.",
		materials:
			"One reusable artwork Material definition, selected by Item json.artwork.materialUid fallback or ordered json.artwork.alternatives Condition/Material pairs. Graph item-material and artwork-condition edges retain alternative occurrences without evaluation. Image references remain exact resource UIDs in json.",
		atmospheres:
			"One reusable Atmosphere definition. spaces.atmosphere_uid and outcomes.atmosphere_uid -> uid. Outcome references target the captured runtime origin instance, never every Space using that definition. No active runtime environment is evaluated.",
		graph_nodes:
			"One existing graph node. id is namespaced (item:<UID>, space:<UID>, etc.); use id verbatim, never split IDs on punctuation. missing=1 preserves an absent authored target. source_json is an exact canonical config path array. Logic-node json.ownerItemUid plus localUid identifies the exact authored local definition.",
		graph_operations:
			"One existing reified authored operation, including owned Lines, interactions and scheduling records. id is opaque; owner_id -> graph_nodes.id. line_uid -> lines.uid when present. json preserves the complete recipe in data, its exact source. An interval record is a schedule, not an additional Line execution.",
		graph_edges:
			"One relationship occurrence. from_id/to_id -> graph_nodes.id; operation_id -> graph_operations.id when present. id,set_id,roll_id are opaque identities. source_json is the exact config path; json.annotations retains roles, gates and branch metadata. Multiple edges can describe ONE leaf Outcome: never count edges as output quantities. Read distinct kind values to discover relationship vocabulary.",
	},
	guide: `Read-only analytical SQLite projection; no Runtime, Board state, feasibility or acquisition estimates.
Start with sql_schema, then small SELECTs; use LIMIT and explicit ORDER BY for repeatable pages.
SQL values: TEXT/INTEGER/REAL/NULL; booleans are 0/1. All *_ms columns are milliseconds; indexes are zero-based. json/config_json/source_json columns are JSON TEXT, preserved as strings in JSONL. Use json_extract, json_each or json_tree to explore every field, including fields without normalized columns.
RuleSet and Condition UIDs are scoped to one authored Item. Join their tables on owner_id AND uid; owner_item_uid identifies the authored Item. Counter UIDs identify global catalogue symbols: join counter_uid to counters.uid. Item initial equipment is separate in initial_counters, joined by owner_item_uid plus counter_uid. Counter rules and effects reference one symbol regardless of possible Self definitions; graph operation subjects retain participant possibilities. Group/Any counterparty selectors are supported. Counter values, bounds and deltas use authored decimal values.
Item groups are authored definition memberships in item_groups. Group selectors retain one authored row; join group_uid (or selector_group_uid) to inspect all concrete member definitions. Membership expansion never changes Line/operation/Outcome counts and never establishes runtime presence or consumability.
Pattern cells remain complete in condition_nodes.json. For type=pattern expand json_each(json,'$.cells') and extend source_json with cells and the cell key. graph_edges rule-reference rows retain the exact selector source and patternCell annotation.
Only one read statement is admitted (SELECT, WITH, EXPLAIN). Bind ? placeholders through params, never interpolate values. Writes, ATTACH, transaction control and PRAGMA statements are rejected.
Limits: 1000 rows, 256 KiB UTF-8 output, 5 seconds of SQL execution, 64 KiB SQL, 128 params, 16 MiB SQLite value length. Overflow/timeout is an error without partial results. Use aggregates or smaller LIMIT pages. JSONL is text, not transport streaming; no header, metadata rows or Markdown fences. Zero rows means empty text. Duplicate output column names require AS aliases. Large integers become exact decimal strings; BLOBs become lowercase hex strings; non-finite numbers are rejected (CAST AS TEXT to inspect them).
Each call captures one accepted project snapshot; a publication/revision change rebuilds the entire database lazily. sql text identifies project/revision; JSONL rows contain only selected columns. To include freshness in JSONL, SELECT project_id,revision,... FROM project CROSS JOIN ... in that same query.
Examples:
SELECT uid,title FROM items WHERE title LIKE ? ORDER BY title,uid LIMIT 20; params=["%wood%"]
SELECT i.uid,i.title,COUNT(l.uid) AS definition_count FROM items i LEFT JOIN lines l ON l.item_uid=i.uid GROUP BY i.uid,i.title ORDER BY definition_count DESC,i.uid LIMIT 20;
SELECT use_type,COUNT(*) AS uses FROM line_uses GROUP BY use_type ORDER BY use_type;
SELECT o.operation_id,s.value AS subject_item_uid,o.move_selector_type,o.move_item_uid,o.move_group_uid FROM outcomes o JOIN graph_operations op ON op.id=o.operation_id JOIN json_each(op.json,'$.selfItemUids') s WHERE o.type='move';
SELECT g.group_uid,i.uid,i.title FROM item_groups g JOIN items i ON i.uid=g.item_uid ORDER BY g.group_uid,i.uid;
SELECT r.owner_item_uid,r.condition_uid,r.source_json,c.key AS cell_index,json_extract(c.value,'$.dx') AS dx,json_extract(c.value,'$.dy') AS dy,json_extract(c.value,'$.expect') AS expectation FROM condition_nodes r,json_each(r.json,'$.cells') c WHERE json_extract(r.json,'$.type')='pattern' ORDER BY r.owner_item_uid,r.condition_uid,r.source_json,c.key;
SELECT kind,COUNT(*) AS occurrences FROM graph_edges GROUP BY kind ORDER BY occurrences DESC,kind;
SELECT i.uid,i.title,json_extract(i.json,'$.artwork.materialUid') AS material_uid FROM items i ORDER BY i.uid LIMIT 10;
SELECT o.item_uid,COUNT(*) AS authored_outputs FROM outcomes o JOIN graph_operations op ON op.id=o.operation_id WHERE op.production_uid IS NOT NULL GROUP BY o.item_uid ORDER BY authored_outputs DESC LIMIT 20;
`,
} as const;
