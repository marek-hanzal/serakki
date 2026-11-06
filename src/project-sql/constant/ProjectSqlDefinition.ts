/** Disposable materialized projections: JSON remains complete; scalar columns make common joins cheap. */
export const ProjectSqlDefinition = {
	bootstrap: `
CREATE TABLE project(project_id TEXT PRIMARY KEY, revision INTEGER, config_json TEXT);
CREATE TABLE graph_nodes(id TEXT PRIMARY KEY, kind TEXT, title TEXT, missing INTEGER, source_json TEXT, json TEXT);
CREATE TABLE graph_operations(id TEXT PRIMARY KEY, owner_id TEXT, kind TEXT, line_uid TEXT, execution_uid TEXT, use_type TEXT, source_json TEXT, json TEXT);
CREATE TABLE graph_edges(id TEXT PRIMARY KEY, from_id TEXT, to_id TEXT, kind TEXT, operation_id TEXT, set_id TEXT, roll_id TEXT, source_json TEXT, json TEXT);
`,
	materialize: `
CREATE TABLE items AS SELECT
 json_extract(i.value,'$.uid') AS uid, json_extract(i.value,'$.title') AS title,
 json_extract(i.value,'$.description') AS description, json_extract(i.value,'$.keywords') AS keywords,
 json_extract(i.value,'$.ui') AS ui, json_extract(i.value,'$.trigger') AS trigger, json_extract(i.value,'$.progress') AS progress,
 json_extract(i.value,'$.lifetime.durationMs') AS lifetime_ms,
 json_extract(i.value,'$.interval.intervalMs') AS interval_ms,
 json_extract(i.value,'$.production.maxQueueSize') AS max_queue_size, i.value AS json
 FROM project p, json_each(p.config_json,'$.items') i;
CREATE UNIQUE INDEX items_uid ON items(uid);
CREATE TABLE item_groups AS SELECT i.uid AS item_uid, g.value AS group_name,
 g.key AS membership_index, json_array('items',i.uid,'groups',g.key) AS source_json
 FROM items i,json_each(i.json,'$.groups') g;
CREATE UNIQUE INDEX item_groups_membership ON item_groups(item_uid,group_name);
CREATE INDEX item_groups_name ON item_groups(group_name);
CREATE TABLE spaces AS SELECT json_extract(s.value,'$.uid') AS uid, s.key AS space_index,
 json_extract(s.value,'$.title') AS title, json_extract(s.value,'$.width') AS width,
 json_extract(s.value,'$.height') AS height, json_extract(s.value,'$.lifetime.durationMs') AS lifetime_ms, json_extract(s.value,'$.interval.intervalMs') AS interval_ms, json_extract(s.value,'$.origin.x') AS origin_x, json_extract(s.value,'$.origin.y') AS origin_y, json_extract(s.value,'$.atmosphereUid') AS atmosphere_uid, s.value AS json
 FROM project p, json_each(p.config_json,'$.spaces') s;
CREATE UNIQUE INDEX spaces_uid ON spaces(uid);
CREATE TABLE behavior_owners AS SELECT 'item:'||i.uid AS owner_id, i.uid AS owner_item_uid, NULL AS owner_space_uid,
 json_array('items',i.uid) AS source_json, i.json FROM items i
 UNION ALL SELECT 'space:'||s.uid, NULL, s.uid, json_array('spaces',s.space_index), s.json FROM spaces s;
CREATE UNIQUE INDEX behavior_owners_id ON behavior_owners(owner_id);
CREATE TABLE lines AS WITH line_bodies AS (SELECT i.owner_item_uid AS item_uid,i.owner_space_uid,i.owner_id,c.key AS line_index,
 NULL AS production_uid,json_insert(i.source_json,'$[#]','reactions','$[#]',r.key,'$[#]','lines','$[#]',c.key) AS source_json,
 json_extract(c.value,'$.uid') AS uid,json_extract(c.value,'$.title') AS title,
 json_extract(c.value,'$.outcome.type') AS outcome_form,c.value AS json
 FROM behavior_owners i,json_each(i.json,'$.reactions') r,json_each(r.value,'$.lines') c
 UNION ALL SELECT i.uid,NULL,'item:'||i.uid,p.key,json_extract(p.value,'$.uid'),
 json_array('items',i.uid,'production','lines',p.key),
 json_extract(p.value,'$.uid'),json_extract(p.value,'$.title'),
 json_extract(p.value,'$.outcome.type'),p.value
 FROM items i,json_each(i.json,'$.production.lines') p
 UNION ALL SELECT i.uid,NULL,'item:'||i.uid,c.key,NULL,
 json_array('items',i.uid,'interactions',m.key,b.value,c.key),
 json_extract(c.value,'$.uid'),json_extract(c.value,'$.title'),
 json_extract(c.value,'$.outcome.type'),c.value
 FROM items i,json_each(i.json,'$.interactions') m,json_each('["dragged","receiver"]') b,json_each(m.value,'$.'||b.value) c
 UNION ALL SELECT i.owner_item_uid,i.owner_space_uid,i.owner_id,c.key,NULL,
 json_insert(i.source_json,'$[#]',t.value,'$[#]','lines','$[#]',c.key),
 json_extract(c.value,'$.uid'),json_extract(c.value,'$.title'),
 json_extract(c.value,'$.outcome.type'),c.value
 FROM behavior_owners i,json_each('["interval","lifetime"]') t,json_each(i.json,'$.'||t.value||'.lines') c)
 SELECT *,json_extract(json,'$.outcome.available') AS outcome_available_condition_uid FROM line_bodies;
CREATE UNIQUE INDEX lines_uid ON lines(uid);
CREATE INDEX lines_owner ON lines(item_uid);
CREATE TABLE line_uses AS SELECT id AS operation_id, owner_id, CASE WHEN substr(owner_id,1,5)='item:' THEN CAST(substr(CAST(owner_id AS BLOB),6) AS TEXT) END AS owner_item_uid, CASE WHEN substr(owner_id,1,6)='space:' THEN CAST(substr(CAST(owner_id AS BLOB),7) AS TEXT) END AS owner_space_uid, line_uid, execution_uid, use_type,
 json_extract(json,'$.execution.sourceUid') AS source_uid,
 json_extract(json,'$.execution.interactionOn') AS interaction_on,
 json_extract(json,'$.execution.interactionBranch') AS interaction_branch,
	json_extract(json,'$.execution.reactionTitle') AS reaction_title,
	json_extract(json,'$.execution.conditionUid') AS reaction_condition_uid,
 json_extract(json,'$.execution.artwork') AS artwork_uid,
 json_extract(json,'$.execution.runtimeMs') AS runtime_ms,
 json_extract(json,'$.execution.weight') AS weight,
 json_extract(json,'$.execution.default') AS is_default,
 json_extract(json,'$.execution.visible') AS visible_condition_uid,
 json_extract(json,'$.execution.available') AS available_condition_uid,
 json_extract(json,'$.executionSource') AS source_json,
 json_extract(json,'$.execution') AS json
 FROM graph_operations WHERE execution_uid IS NOT NULL;
CREATE INDEX line_uses_line ON line_uses(line_uid);
CREATE TABLE line_use_subjects AS SELECT o.id AS operation_id, s.value AS subject_item_uid
 FROM graph_operations o,json_each(o.json,'$.selfItemUids') s WHERE o.kind='line';
CREATE UNIQUE INDEX line_use_subjects_uid ON line_use_subjects(operation_id,subject_item_uid);
CREATE TABLE reactions AS SELECT i.owner_item_uid, i.owner_space_uid, i.owner_id, r.key AS reaction_index,
 json_extract(r.value,'$.uid') AS uid, json_extract(r.value,'$.title') AS title,
 json_extract(r.value,'$.conditionUid') AS condition_uid,
 json_insert(i.source_json,'$[#]','reactions','$[#]',r.key) AS source_json, r.value AS json
 FROM behavior_owners i,json_each(i.json,'$.reactions') r;
CREATE UNIQUE INDEX reactions_owner_uid ON reactions(owner_id,uid);
CREATE TABLE reaction_lines AS SELECT r.owner_item_uid, r.owner_space_uid, r.owner_id, r.uid AS reaction_uid,
 l.key AS line_index, json_extract(l.value,'$.uid') AS line_uid,
 json_extract(l.value,'$.weight') AS weight, json_extract(l.value,'$.available') AS available_condition_uid,
 json_insert(r.source_json,'$[#]','lines','$[#]',l.key) AS source_json, l.value AS json
 FROM reactions r,json_each(r.json,'$.lines') l;
CREATE UNIQUE INDEX reaction_lines_owner_uid ON reaction_lines(owner_id,reaction_uid,line_uid);
CREATE TABLE line_inputs AS SELECT l.uid AS line_uid, i.key AS input_index,
 l.item_uid AS owner_item_uid, l.owner_space_uid, l.owner_id, json_extract(i.value,'$.type') AS type,
 json_extract(i.value,'$.query.selector.type') AS selector_type,
 json_extract(i.value,'$.query.selector.itemUid') AS item_uid,
 json_extract(i.value,'$.query.selector.group') AS group_name,
 json_extract(i.value,'$.query.distance') AS distance,
 json_extract(i.value,'$.mode') AS mode,
 json_extract(i.value,'$.quantity') AS quantity,
 json_extract(i.value,'$.counterUid') AS counter_uid,
 CASE WHEN json_extract(i.value,'$.type')='counter' THEN json_extract(i.value,'$.target.itemUid') END AS counter_owner_item_uid,
 json_extract(i.value,'$.target.type') AS counter_target_type,
 json_extract(i.value,'$.target.distance') AS counter_distance,
 json_extract(i.value,'$.cost') AS counter_cost, i.value AS json
 FROM lines l, json_each(l.json,'$.input') i;
CREATE INDEX line_inputs_line ON line_inputs(line_uid);
CREATE INDEX line_inputs_item ON line_inputs(item_uid);
CREATE TABLE interactions AS SELECT i.uid AS item_uid, m.key AS interaction_index,
 json_extract(m.value,'$.uid') AS uid, json_extract(m.value,'$.on') AS interaction_on,
 json_extract(m.value,'$.available') AS available_condition_uid,
 json_extract(m.value,'$.selector.type') AS selector_type,
 json_extract(m.value,'$.selector.itemUid') AS selector_item_uid,
 json_extract(m.value,'$.selector.group') AS selector_group_name,
 json_array('items',i.uid,'interactions',m.key) AS source_json, m.value AS json
 FROM items i, json_each(i.json,'$.interactions') m;
CREATE UNIQUE INDEX interactions_owner_uid ON interactions(item_uid,uid);
CREATE TABLE interaction_lines AS SELECT m.item_uid AS owner_item_uid, m.uid AS interaction_uid,
 b.value AS branch, l.key AS line_index, json_extract(l.value,'$.uid') AS line_uid,
 json_extract(l.value,'$.weight') AS weight, json_extract(l.value,'$.available') AS available_condition_uid,
 json_insert(m.source_json,'$[#]',b.value,'$[#]',l.key) AS source_json
 FROM interactions m,json_each('["dragged","receiver"]') b,json_each(m.json,'$.'||b.value) l;
CREATE UNIQUE INDEX interaction_lines_owner_branch_uid ON interaction_lines(owner_item_uid,interaction_uid,branch,line_uid);

CREATE TABLE outcome_sets AS SELECT o.id AS operation_id, CASE WHEN substr(o.owner_id,1,5)='item:' THEN CAST(substr(CAST(o.owner_id AS BLOB),6) AS TEXT) END AS owner_item_uid, CASE WHEN substr(o.owner_id,1,6)='space:' THEN CAST(substr(CAST(o.owner_id AS BLOB),7) AS TEXT) END AS owner_space_uid, o.owner_id, json_extract(o.json,'$.data.outcome.type') AS outcome_form, s.key AS set_index,
 json_extract(s.value,'$.weight') AS weight,
 json_extract(s.value,'$.available') AS available_condition_uid, s.value AS json
 FROM graph_operations o, json_each(CASE json_extract(o.json,'$.data.outcome.type') WHEN 'roll' THEN json_array(json_set(json_extract(o.json,'$.data.outcome'),'$.weight',1)) WHEN 'roll-set' THEN json_extract(o.json,'$.data.outcome.sets') END) s;
CREATE TABLE outcome_rolls AS SELECT s.operation_id, s.owner_item_uid, s.owner_space_uid, s.owner_id, s.outcome_form, s.set_index, r.key AS roll_index,
 json_extract(r.value,'$.chance') AS chance, r.value AS json
 FROM outcome_sets s, json_each(s.json,'$.roll') r;
CREATE TABLE outcomes AS WITH outcome_groups AS (
 SELECT r.operation_id,r.owner_item_uid,r.owner_space_uid,r.owner_id,r.outcome_form,r.set_index,r.roll_index,r.json FROM outcome_rolls r
 UNION ALL
 SELECT s.operation_id,s.owner_item_uid,s.owner_space_uid,s.owner_id,s.outcome_form,s.set_index,NULL,s.json FROM outcome_sets s WHERE json_extract(s.json,'$.type')='sequence'
 UNION ALL
 SELECT o.id,CASE WHEN substr(o.owner_id,1,5)='item:' THEN CAST(substr(CAST(o.owner_id AS BLOB),6) AS TEXT) END,
 CASE WHEN substr(o.owner_id,1,6)='space:' THEN CAST(substr(CAST(o.owner_id AS BLOB),7) AS TEXT) END,o.owner_id,'sequence',NULL,NULL,
 CASE o.kind WHEN 'lifetime' THEN json_extract(o.json,'$.data') ELSE json_extract(o.json,'$.data.outcome') END
 FROM graph_operations o WHERE (o.kind='lifetime' AND json_extract(o.json,'$.data.type')='sequence')
 OR (o.kind='line' AND json_extract(o.json,'$.data.outcome.type')='sequence')
) SELECT r.operation_id, r.owner_item_uid, r.owner_space_uid, r.owner_id, r.outcome_form, r.set_index, r.roll_index, o.key AS outcome_index,
 json_extract(o.value,'$.time') AS game_time, json_extract(o.value,'$.atmosphereUid') AS atmosphere_uid,
 json_extract(o.value,'$.type') AS type, json_extract(o.value,'$.subject') AS subject, json_extract(o.value,'$.itemUid') AS item_uid,
 json_extract(o.value,'$.placement') AS placement, json_extract(o.value,'$.destination') AS destination_json,
 json_extract(o.value,'$.quantity.min') AS quantity_min, json_extract(o.value,'$.quantity.max') AS quantity_max,
 CASE WHEN json_extract(o.value,'$.type')='move' THEN json_extract(o.value,'$.target.type') END AS move_selector_type,
 CASE WHEN json_extract(o.value,'$.type')='move' THEN json_extract(o.value,'$.target.itemUid') END AS move_item_uid,
 CASE WHEN json_extract(o.value,'$.type')='move' THEN json_extract(o.value,'$.target.group') END AS move_group_name,
 json_extract(o.value,'$.productionUid') AS production_uid,
 CASE WHEN json_extract(o.value,'$.type')='order' THEN json_extract(o.value,'$.target.itemUid') END AS order_owner_item_uid,
 CASE WHEN json_extract(o.value,'$.type')='order' THEN json_extract(o.value,'$.target.type') END AS order_target_type,
 CASE WHEN json_extract(o.value,'$.type')='order' THEN json_extract(o.value,'$.target.distance') END AS order_distance,
 json_extract(o.value,'$.counterUid') AS counter_uid,
 CASE WHEN json_extract(o.value,'$.type')='counter' THEN json_extract(o.value,'$.target.itemUid') END AS counter_owner_item_uid,
 CASE WHEN json_extract(o.value,'$.type')='counter' THEN json_extract(o.value,'$.target.type') END AS counter_target_type,
 CASE WHEN json_extract(o.value,'$.type')='counter' THEN json_extract(o.value,'$.target.distance') END AS counter_distance,
 json_extract(o.value,'$.delta') AS counter_delta,
 CASE WHEN json_extract(o.value,'$.type')='item' THEN json_extract(o.value,'$.target.type') END AS drop_target_type,
 CASE WHEN json_extract(o.value,'$.type')='item' THEN json_extract(o.value,'$.target.spaceUid') END AS drop_target_space_uid,
 CASE WHEN json_extract(o.value,'$.target.type')='position' THEN json_extract(o.value,'$.target.x') END AS drop_target_x,
 CASE WHEN json_extract(o.value,'$.target.type')='position' THEN json_extract(o.value,'$.target.y') END AS drop_target_y,
 json_extract(o.value,'$.available') AS available_condition_uid,
 CASE WHEN json_extract(o.value,'$.type')='lock' THEN json_extract(o.value,'$.unlock') END AS unlock_condition_uid, o.value AS json
 FROM outcome_groups r, json_each(r.json,'$.outcome') o;
CREATE INDEX outcomes_item ON outcomes(item_uid);
CREATE INDEX outcomes_operation ON outcomes(operation_id,set_index,roll_index);
CREATE TABLE space_items AS SELECT s.uid AS space_uid, b.key AS placement_index,
 json_extract(b.value,'$.itemUid') AS item_uid,
 json_extract(b.value,'$.x') AS x, json_extract(b.value,'$.y') AS y, b.value AS json
 FROM spaces s, json_each(s.json,'$.board') b;
CREATE INDEX space_items_item ON space_items(item_uid);
CREATE TABLE conditions AS SELECT i.owner_item_uid, i.owner_space_uid, i.owner_id, j.key AS condition_index,
 json_extract(j.value,'$.uid') AS uid, json_extract(j.value,'$.title') AS title,
 json_insert(i.source_json,'$[#]','conditions','$[#]',j.key) AS source_json, j.value AS json
 FROM behavior_owners i,json_each(i.json,'$.conditions') j;
CREATE UNIQUE INDEX conditions_owner_uid ON conditions(owner_id,uid);
CREATE TABLE condition_nodes AS
 WITH RECURSIVE nodes(owner_item_uid,owner_space_uid,owner_id,condition_uid,parent_uid,node_index,source_json,json) AS (
  SELECT c.owner_item_uid,c.owner_space_uid,c.owner_id,c.uid,NULL,0,
   json_insert(c.source_json,'$[#]','root'),json_extract(c.json,'$.root')
  FROM conditions c
  UNION ALL
  SELECT n.owner_item_uid,n.owner_space_uid,n.owner_id,n.condition_uid,json_extract(n.json,'$.uid'),j.key,
   json_insert(n.source_json,'$[#]','children','$[#]',j.key),j.value
  FROM nodes n,json_each(n.json,'$.children') j
 ) SELECT * FROM nodes;
CREATE TABLE rule_sets AS SELECT n.owner_item_uid,n.owner_space_uid,n.owner_id,n.condition_uid,n.node_index AS rule_set_index,
 json_extract(n.json,'$.uid') AS uid,json_extract(n.json,'$.title') AS title,coalesce(json_extract(n.json,'$.not'),0) AS negated,
 json_extract(n.json,'$.operator') AS operator,n.parent_uid,n.source_json,n.json
 FROM condition_nodes n WHERE json_extract(n.json,'$.type')='group';
CREATE UNIQUE INDEX rule_sets_owner_uid ON rule_sets(owner_id,uid);
CREATE TABLE counters AS SELECT i.uid AS owner_item_uid, j.key AS counter_index,
 json_extract(j.value,'$.uid') AS uid,
 json_extract(j.value,'$.title') AS title, json_extract(j.value,'$.initial') AS initial_value,
 json_extract(j.value,'$.min.base') AS minimum, json_extract(j.value,'$.max.base') AS maximum,
 json_array('items',i.uid,'counters',j.key) AS source_json, j.value AS json
 FROM items i,json_each(i.json,'$.counters') j;
CREATE UNIQUE INDEX counters_owner_uid ON counters(owner_item_uid,uid);
CREATE TABLE influences AS SELECT i.uid AS owner_item_uid, 'production' AS consumer_type,
 json_extract(p.value,'$.uid') AS consumer_uid, 'runtimeMs' AS value_field, j.key AS influence_index,
 json_extract(j.value,'$.uid') AS uid, json_extract(j.value,'$.title') AS title,
 json_extract(j.value,'$.conditionUid') AS condition_uid,
 json_array('items',i.uid,'production','lines',p.key,'runtimeMs','influences',j.key) AS source_json, j.value AS json
 FROM items i,json_each(i.json,'$.production.lines') p,json_each(p.value,'$.runtimeMs.influences') j
 UNION ALL SELECT c.owner_item_uid, 'counter', c.uid, b.field, j.key,
 json_extract(j.value,'$.uid'), json_extract(j.value,'$.title'), json_extract(j.value,'$.conditionUid'),
 json_insert(c.source_json,'$[#]',b.field,'$[#]','influences','$[#]',j.key), j.value
 FROM counters c CROSS JOIN (SELECT 'min' AS field UNION ALL SELECT 'max') b
 CROSS JOIN json_each(c.json,'$.' || b.field || '.influences') j;
CREATE UNIQUE INDEX influences_value_uid ON influences(owner_item_uid,consumer_type,consumer_uid,value_field,uid);
CREATE TABLE counter_rules AS SELECT r.owner_item_uid, r.owner_space_uid, r.owner_id, r.condition_uid, r.parent_uid AS rule_set_uid, r.node_index AS rule_index,
 json_extract(r.json,'$.target.itemUid') AS counter_owner_item_uid,
 json_extract(r.json,'$.counterUid') AS counter_uid, json_extract(r.json,'$.target.type') AS target_type,
 json_extract(r.json,'$.target.distance') AS distance,
 json_extract(r.json,'$.min') AS minimum, json_extract(r.json,'$.max') AS maximum,
 json_extract(r.json,'$.minInclusive') AS minimum_inclusive, json_extract(r.json,'$.maxInclusive') AS maximum_inclusive,
 json_extract(r.json,'$.not') AS is_negated,
 r.source_json, r.json AS json
 FROM condition_nodes r WHERE json_extract(r.json,'$.type')='counter';
CREATE INDEX counter_rules_target ON counter_rules(counter_owner_item_uid,counter_uid);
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
		item_groups:
			"One authored Item-definition membership, keyed by (item_uid,group_name). group_name is a trimmed case-sensitive project-derived name, not a UID entity. membership_index/source_json retain the exact authored occurrence. Join group selectors to group_name to inspect concrete definition members; no runtime instances or availability are projected.",
		behavior_owners:
			"One authored Item or Space definition owning local behavior. owner_id is the exact namespaced graph node; owner_item_uid and owner_space_uid are mutually exclusive. source_json is the exact canonical owner path. Join shared local logic on owner_id plus local UID; no runtime owner or execution is projected.",
		lines: "One atemporal Line definition, owned by a Production, Reaction, timer, or interaction branch. uid is project-unique; item_uid -> items.uid. production_uid is NULL outside Production, otherwise the exact embedding Production UID; source_json identifies the actual nested body. owner_id joins behavior_owners and qualifies local Condition references for both Item and Space; owner_space_uid is set only for Space Lines. outcome_available_condition_uid is the optional owner-local gate on a direct Sequence or Rolls root. Execution availability, duration and selection weight live in line_uses.",
		line_uses:
			"owner_id qualifies the authored Item or Space; owner_item_uid and owner_space_uid are mutually exclusive. Space uses have no Self Item, work duration, UI, Default or termination; Lifetime uses trigger=space-lifetime. One execution of an owned Line: production, interval, lifetime, reaction or interaction. line_uid -> lines.uid; operation_id -> graph_operations.id. execution_uid identifies an exact consumer/candidate pair; source_uid is the Reaction/Interaction header UID for those uses, the Production UID for Production, or the embedded Line UID for Interval/Lifetime. owner_id qualifies optional available and Reaction references; Item-only owner_item_uid -> items.uid qualifies optional visible and Influence references; artwork_uid belongs only to Production. Interaction uses expose interaction_on, interaction_branch and candidate weight; Reaction uses expose reaction_title, reaction_condition_uid and candidate weight; runtime_ms and is_default are NULL. Timers execute immediately; their scheduling is on items or spaces according to owner_id. Selection weight belongs to each weighted candidate.",
		reactions:
			"One Item- or Space-local Reaction header, keyed by (owner_id,uid); owner_item_uid and owner_space_uid are mutually exclusive. condition_uid joins conditions on BOTH owner_id and uid. Candidates live in reaction_lines, never a fabricated scalar line_uid on the header. source_json is the exact authored occurrence. A true activation remains waiting until success/noop; unavailable candidates or blocked Outcomes keep it pending, and false cancels/rearms it. No work duration, queue, Job or runtime pending state is projected.",
		reaction_lines:
			"One ordered weighted candidate in a Reaction, keyed by (owner_id,reaction_uid,line_uid); line_index is its zero-based position. Join reactions on owner_id + reaction_uid=uid and lines on owner_id + line_uid=uid. Match line_uses on use_type='reaction' AND owner_id AND source_uid=reaction_uid AND line_uid. weight is authored relative selection weight, not a normalized probability. available_condition_uid is this candidate's optional owner-local Condition. source_json points to reactions[index].lines[line_index]; it never implies that this candidate ran.",
		line_use_subjects:
			"One statically known possible Self definition per Line operation. Join on operation_id; subject_item_uid + a Self Counter UID joins counters. Apply Target and Receive Dragged branches expand their actual selector, including Any over the accepted definitions; Self never substitutes the definition author. This projects authored possibilities, not runtime eligibility. Ordinary consumers bind their owner; counterparty branches expand their Item/Group/Any selector. Conditions still belong to owner_item_uid.",
		line_inputs:
			"owner_id qualifies the exact authored Item or Space; owner_item_uid and owner_space_uid are mutually exclusive. One authored input per Line definition, keyed by (line_uid,input_index). line_uid -> lines.uid; owner_id is the exact authored Line owner. type distinguishes materials and counter. Material selector_type='item' uses item_uid -> items.uid; selector_type='group' uses group_name -> item_groups.group_name and leaves item_uid NULL. selector_type='any' leaves both item_uid and group_name NULL. This row is not multiplied by selector expansion; graph_edges line-material expands concrete members with the original selector provenance. Materials retain distance, mode and exact positive quantity. Queried Counter costs use BOTH counter_owner_item_uid + counter_uid to join counters. Self leaves counter_owner_item_uid NULL because its namespace binds through each Line use and Interaction subject; with counter_target_type, optional counter_distance and counter_cost. Counter queries remain exact-Item only. One queried payer supplies the entire cost when the Line starts; this is not Item delivery or an inferred runtime payment. Production owns buffers/delivery; Reaction reads direct Board candidates. Repeated inputs stay separate. Join line_uses explicitly to count uses.",
		interactions:
			"One atomic Apply/Receive header keyed by (item_uid,uid), with interaction_index retaining authored priority. interaction_on is apply or receive. First matching Apply on the source precedes first matching Receive on the target; selected rejection never retries. The definition owner claims inputs and applies Outcomes first: dragged for Apply, target for Receive. selector_type is item, group or any; selector_item_uid and selector_group_name are NULL for any. available_condition_uid is the optional author-local gate for the whole selected interaction, evaluated with author Self. Outcomes belong to embedded branch Lines, never the header.",
		interaction_lines:
			"One weighted Line candidate per exact (owner_item_uid,interaction_uid,branch,line_uid). branch is dragged or receiver; line_uses encodes the corresponding runtime Self branch as dragged or target and source_uid is interaction_uid. available_condition_uid is the candidate's optional author-local Condition, evaluated with its branch Self. No Job, timer or duration is implied.",
		outcome_sets:
			"owner_id qualifies Item- or Space-local gates; owner_item_uid and owner_space_uid are mutually exclusive. One alternative set per graph operation, keyed by (operation_id,set_index). Sequence roots have no set row. Their optional gate is on lines.outcome_available_condition_uid for a Line or graph_operations.json data.available for a direct Lifetime. direct roll roots retain implicit set_index 0 with weight 1. json.type distinguishes sequence from roll payloads within a weighted set. operation_id -> graph_operations.id. weight is an authored relative weight, never a normalized probability. Sets are alternatives, not cumulative outputs. owner_id qualifies their optional available reference into conditions.",
		outcome_rolls:
			"outcome_form preserves the authored root (sequence, roll or roll-set); roll has no authored sets, represented here by implicit set_index 0 and weight 1. Direct sequence roots and weighted sequence sets have no roll row. One roll in a set, keyed by (operation_id,set_index,roll_index); join outcome_sets on BOTH operation_id and set_index. Every roll in the selected set is attempted. chance is the shared probability from 0 to 1; 1 always passes without a random draw.",
		outcomes:
			"owner_id qualifies Item- or Space-local gates; owner_item_uid and owner_space_uid are mutually exclusive. One leaf occurrence, keyed by (operation_id,set_index,roll_index,outcome_index). A direct sequence root has NULL set_index and roll_index; a weighted sequence has its authored set_index and NULL roll_index. Only real rolls join outcome_rolls on ALL three parent keys. Sequence leaves are direct authored outcomes, never synthetic rolls. item_uid -> items.uid when present. Each Line is projected through its owning execution. A direct Lifetime uses the owner-qualified lifetime operation, with Item Self identified by owner_item_uid. Zero chance/quantity and disabled guards remain authored facts. quantity_min/max are authored output bounds, never expected yields. Unconditional leaves have NULL available_condition_uid. A conditional leaf retains its exact authored available Condition reference, qualified by owner_id; no Constant references are invented. item_uid is the separate output target. game_time is the absolute world-time assignment in game minutes [0,1440) for type=time; NULL for other types, never a duration or evaluated runtime clock. Order uses production_uid plus order_owner_item_uid for a query target; Self leaves its target owner column NULL. Resolve Self through line_use_subjects for a Line or owner_item_uid for a direct Item Lifetime. order_target_type and order_distance retain selection scope. Join line_uses with use_type=production, owner_item_uid=order_owner_item_uid and source_uid=production_uid; the referenced Line UID alone is insufficient. Order is one queue intent, never an authored Item output. Counter mutations expose the signed counter_delta, counter_target_type and optional counter_distance. Targeted Item Drop exposes drop_target_type, an explicit drop_target_space_uid for remote targets, and drop_target_x and drop_target_y for exact positions. Move uses move_selector_type, move_item_uid and move_group_name for its direct optional target; NULL selector means Wander. line_use_subjects identifies actual Self independently of that target. Lock uses optional unlock_condition_uid joined to conditions on owner_id + uid; NULL means a permanent lock. It is a local expiry reference, not an eligibility gate or Item output; no saved pool choice is projected. Some Outcome types have no item_uid or quantity bounds; inspect json.",
		spaces: "One Space definition, uid -> authored destinations; atmosphere_uid -> atmospheres.uid. lifetime_ms/interval_ms are authored schedules; origin_x/y are optional zero-based coordinates (NULL means conventional geometry center). No live room instances, timer phase or occupancy.",
		space_items:
			"One initial placement, keyed by (space_uid,placement_index). space_uid -> spaces.uid; item_uid -> items.uid. x/y are zero-based authored coordinates. Counts are placements, not production.",
		condition_nodes:
			"One ordered tree node. Join its Condition on (owner_id,condition_uid); parent_uid identifies the immediate group and is NULL at the root. source_json retains each exact authored path.",
		rule_sets:
			"One embedded AND or OR group, keyed by (owner_id,uid); UIDs remain unique across all groups of that Item or Space. condition_uid joins its parent Condition on the SAME owner_id. negated reverses the whole group result after primitive NOT. owner_item_uid and owner_space_uid are mutually exclusive. parent_uid is NULL at the root; source_json is its exact authored path and json.children retains its ordered nodes.",
		conditions:
			"One Item- or Space-local Condition, keyed by (owner_id,uid); owner_item_uid and owner_space_uid are mutually exclusive. Join every gate using BOTH owner_id and condition UID. json.root contains the complete tree; source_json preserves its exact authored position.",
		influences:
			"One embedded Influence, keyed by (owner_item_uid,consumer_type,consumer_uid,value_field,uid). consumer_type is production or counter; consumer_uid is the exact owner's raw UID. value_field is runtimeMs for Production or min/max for a Counter. condition_uid resolves to conditions using BOTH owner_item_uid and uid. json.modifier retains the factor or signed adjustment in the owning field's units. No effective runtime value or limit is computed.",
		counters:
			"One Item-local Counter definition, keyed by (owner_item_uid,uid). title stores its single English translatable Name, shared by Studio and player presentation. Names need not be unique and never transfer values; references use the immutable local UID. initial_value is the explicit fresh-instance value. minimum/maximum are the authored base bounds; NULL is absent and at least one exists. Values use two decimal places with a separate technical safety guard. No current runtime value or influenced limit is projected.",
		counter_rules:
			"One Counter primitive occurrence, addressed by source_json. The enclosing Condition resolves on (owner_id,condition_uid); rule_set_uid is NULL for a primitive root; the selected Counter resolves on BOTH counter_owner_item_uid and counter_uid. Self leaves counter_owner_item_uid NULL: the caller subject owns that namespace. Resolve concrete occurrences through graph_edges rule-counter with its exact source_json and Counter-node owner; query selects instances of the exact target Item. minimum/maximum are comparison bounds, with explicit inclusivity and primitive NOT. These predicates are not material consumption or Counter mutations.",
		materials:
			"One reusable artwork Material definition, selected by Item json.artwork.materialUid fallback or ordered json.artwork.alternatives Condition/Material pairs. Graph item-material and artwork-condition edges retain alternative occurrences without evaluation. Image references remain exact resource UIDs in json.",
		atmospheres:
			"One reusable Atmosphere definition. spaces.atmosphere_uid and outcomes.atmosphere_uid -> uid. Outcome references target the captured runtime origin instance, never every Space using that definition. No active runtime environment is evaluated.",
		graph_nodes:
			"One existing graph node. id is namespaced (item:<UID>, space:<UID>, etc.); use id verbatim, never split IDs on punctuation. missing=1 preserves an absent authored target. source_json is an exact canonical config path array. Logic-node json.ownerItemUid or json.ownerSpaceUid plus localUid identifies the exact authored local definition.",
		graph_operations:
			"One existing reified authored operation, including owned Lines, interactions and scheduling records. id is opaque; owner_id -> graph_nodes.id. line_uid -> lines.uid when present. json preserves exact data, execution and executionSource. A lifetime/interval record is a schedule, not an additional Line execution.",
		graph_edges:
			"One relationship occurrence. from_id/to_id -> graph_nodes.id; operation_id -> graph_operations.id when present. id,set_id,roll_id are opaque identities. source_json is the exact config path; json.annotations retains roles, gates and branch metadata. Multiple edges can describe ONE leaf Outcome: never count edges as output quantities. Read distinct kind values to discover relationship vocabulary.",
	},
	guide: `Read-only analytical SQLite projection; no Runtime, Board state, feasibility or acquisition estimates.
Start with sql_schema, then small SELECTs; use LIMIT and explicit ORDER BY for repeatable pages.
SQL values: TEXT/INTEGER/REAL/NULL; booleans are 0/1. All *_ms columns are milliseconds; indexes are zero-based. json/config_json/source_json columns are JSON TEXT, preserved as strings in JSONL. Use json_extract, json_each or json_tree to explore every field, including fields without normalized columns.
RuleSet/Condition/Reaction UIDs are scoped to one authored Item or Space. Join their tables on owner_id AND uid; owner_item_uid and owner_space_uid are mutually exclusive. Counters remain Item-only, joined on owner_item_uid AND uid. Influence identity additionally requires consumer_type, consumer_uid and value_field; join its Condition by owner_item_uid plus condition_uid=uid. A UID-only join mixes unrelated definitions. Counter rules and mutations carry counter_owner_item_uid separately from the operation/rule owner. Counter values, bounds, costs and deltas use authored decimal values; duration adjustments remain milliseconds in their modifier JSON.
Item groups are authored definition memberships in item_groups. Group selectors retain one authored row; join group_name (or selector_group_name) to inspect all concrete member definitions. Membership expansion never changes Line/operation/Outcome counts and never establishes runtime presence or consumability.
Pattern cells remain complete in condition_nodes.json. For type=pattern expand json_each(json,'$.cells') and extend source_json with cells and the cell key. graph_edges rule-reference rows retain the exact selector source and patternCell annotation.
Only one read statement is admitted (SELECT, WITH, EXPLAIN). Bind ? placeholders through params, never interpolate values. Writes, ATTACH, transaction control and PRAGMA statements are rejected.
Limits: 1000 rows, 256 KiB UTF-8 output, 5 seconds of SQL execution, 64 KiB SQL, 128 params, 16 MiB SQLite value length. Overflow/timeout is an error without partial results. Use aggregates or smaller LIMIT pages. JSONL is text, not transport streaming; no header, metadata rows or Markdown fences. Zero rows means empty text. Duplicate output column names require AS aliases. Large integers become exact decimal strings; BLOBs become lowercase hex strings; non-finite numbers are rejected (CAST AS TEXT to inspect them).
Each call captures one accepted project snapshot; a publication/revision change rebuilds the entire database lazily. sql text identifies project/revision; JSONL rows contain only selected columns. To include freshness in JSONL, SELECT project_id,revision,... FROM project CROSS JOIN ... in that same query.
Examples:
SELECT uid,title FROM items WHERE title LIKE ? ORDER BY title,uid LIMIT 20; params=["%wood%"]
SELECT i.uid,i.title,COUNT(l.uid) AS definition_count FROM items i LEFT JOIN lines l ON l.item_uid=i.uid GROUP BY i.uid,i.title ORDER BY definition_count DESC,i.uid LIMIT 20;
SELECT use_type,COUNT(*) AS uses FROM line_uses GROUP BY use_type ORDER BY use_type;
SELECT o.operation_id,s.subject_item_uid,o.move_selector_type,o.move_item_uid,o.move_group_name FROM outcomes o JOIN line_use_subjects s ON s.operation_id=o.operation_id WHERE o.type='move';
SELECT g.group_name,i.uid,i.title FROM item_groups g JOIN items i ON i.uid=g.item_uid ORDER BY g.group_name,i.uid;
SELECT r.owner_item_uid,r.condition_uid,r.source_json,c.key AS cell_index,json_extract(c.value,'$.dx') AS dx,json_extract(c.value,'$.dy') AS dy,json_extract(c.value,'$.expect') AS expectation FROM condition_nodes r,json_each(r.json,'$.cells') c WHERE json_extract(r.json,'$.type')='pattern' ORDER BY r.owner_item_uid,r.condition_uid,r.source_json,c.key;
SELECT kind,COUNT(*) AS occurrences FROM graph_edges GROUP BY kind ORDER BY occurrences DESC,kind;
SELECT i.uid,i.title,json_extract(i.json,'$.artwork.materialUid') AS material_uid FROM items i ORDER BY i.uid LIMIT 10;
SELECT o.item_uid,COUNT(*) AS authored_outputs FROM outcomes o JOIN graph_operations op ON op.id=o.operation_id WHERE op.execution_uid IS NOT NULL GROUP BY o.item_uid ORDER BY authored_outputs DESC LIMIT 20;
`,
} as const;
