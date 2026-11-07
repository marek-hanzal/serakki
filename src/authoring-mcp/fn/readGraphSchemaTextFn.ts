import { z } from "zod";
import { GraphFlowQuerySchema } from "~/graph/schema/GraphFlowQuerySchema";
import { GraphOperationsQuerySchema } from "~/graph/schema/GraphOperationsQuerySchema";
import { GraphSearchQuerySchema } from "~/graph/schema/GraphSearchQuerySchema";
import { GraphDiscoveryQuerySchema } from "~/graph/schema/GraphDiscoveryQuerySchema";
import { GraphBatchQuerySchema } from "~/graph/schema/GraphBatchQuerySchema";
import { GraphOperationReadSchema } from "~/graph/schema/GraphOperationReadSchema";
import type { GraphEdgeKindSchema } from "~/graph/schema/GraphEdgeKindSchema";

const edgeKinds: Record<GraphEdgeKindSchema.Type, string> = {
	"item-material":
		"Item → alternative visual Material. Exact artwork.alternatives[index] source paths preserve priority. These are presentation references, never gameplay inputs or acquisition sources; base Material assignments remain available through the Item catalogue.",
	"artwork-condition":
		"Item → its local appearance Condition. Exact artwork.alternatives[index].conditionUid paths retain first-match priority; no runtime Condition is evaluated. No operation, gameplay input or output is implied.",
	"drop-target":
		"Authored Item/Group/Any selector for targeted spawn; complete placement precedes at most the first new identity's ordinary Interaction. Never an Item output.",
	"order-outcome":
		"Line author → selected Item definition whose exact Production use is ordered. Compact metadata retains productionUid, target type and query reach; Self endpoints follow the operation's actual subject namespace. This requests one ordinary queue intent on the nearest accepting live candidate, never an Item producer or acquisition-flow output.",
	"background-material":
		"Atmosphere → visual Material. Each exact timeline assignment is a reference with its config source path, never gameplay material consumption or a light source.",
	"rule-space":
		"Group or primitive-root Condition → selected Space definition in an In Space or Atmosphere Point Rule. Retains the exact Rule occurrence and NOT.",
	"rule-atmosphere-point":
		"Group or primitive-root Condition → the Atmosphere owning its selected point. Metadata retains the exact pointUid and NOT. This is an authored reference and does not evaluate the Rule.",
	"atmosphere-outcome":
		"Line owner → selected Atmosphere definition. Reference participants retain operation/set/roll/leaf provenance; the exact runtime target is the captured physical-origin instance, never a produced resource or flow output.",
	"line-material":
		"Each concrete selected material definition → line owner; compact metadata identifies quantity, consume/reserve mode and authored group when selected. Group membership expands participants, never operation/output counts or runtime availability.",
	"counter-input":
		"Selected Item-local Counter → Line owner. This is an exact cost paid by one instance when the Line starts, never delivered material or an acquisition-flow source. Compact metadata retains input index, cost and query distance.",
	"line-item-outcome": "Line owner → item outcome; includes outcomes of Interval-selected lines.",
	"interval-item-outcome": "Interval owner → Item spawned by a direct pulse sequence.",
	"interaction-item-outcome":
		"Interaction author → Item spawned by a direct Dragged or Target sequence.",
	"lifetime-item-outcome": "Lifetime owner → directly spawned Item at expiry.",
	"reaction-item-outcome": "Reaction owner → Item spawned by its direct sequence.",
	"line-condition":
		"Line owner → its referenced Condition. Production and weighted candidate uses own optional available; Production additionally owns optional visible. Each occurrence keeps conditionField, operation identity and its exact definition or binding source path. This is a reference, not a production or consumption relation.",
	"interaction-condition":
		"Interaction author → the optional Condition gating the selected whole interaction with author Self. Exact header source paths remain separate from branch candidate availability.",
	"reaction-condition":
		"Line owner → the exact Item-local Condition that triggers this Reaction use. The edge keeps that Reaction's operation and conditionUid source path. A trigger is distinct from the candidate use's optional availability Condition, never a material input or acquisition-flow source.",
	"line-influence":
		"Production Line → an Influence on runtimeMs; each occurrence keeps its zero-based influenceIndex, Line operation identity and source path. Follow influence-condition and condition-ruleset to inspect authored requirements. This reference does not establish runtime activity, effective duration, consumption or production.",
	"outcome-set-condition":
		"Behavior author → the optional available Condition on a direct timer sequence or weighted Outcome alternative. Each occurrence preserves outcomeConditionField, operation and exact source path. Weighted alternatives retain their set identity; this reference never becomes a flow source or output.",
	"lock-unlock-condition":
		"Lock → owner-local unlock Condition. A reference, never an eligibility gate or an Item output.",
	"outcome-condition":
		"Line author → a leaf Outcome's optional available Condition. Each occurrence preserves outcomeConditionField, set/roll/outcome indices, operation and exact source path, including repeated targets and chance-zero rolls. This is a reference, never consumption or production.",
	"move-target":
		"Line author → Item definitions expanded from the Move Outcome’s direct target selector. Exact operation and source identify a reference, never a route or concrete runtime target.",
	"move-outcome":
		"Line author → each statically known exact Self definition; advances by at most one neighboring step/contact using the Outcome’s direct target or Wander, possibly through an Apply or Receive rule. First matching Apply precedes first matching Receive. Counterparty Self expands the actual selector without inventing a namespace. This is not an Item producer.",
	"replace-outcome":
		"Retire exact Self and create a fresh independent identity at its released cell.",
	"self-drop-outcome": "Relocate exact Self without creating an Item.",
	"remove-outcome":
		"Line author → each statically known exact Self definition as the removed subject; unknown incoming Self has no fabricated endpoint. This is explicit removal behavior, never an Item producer.",
	"interaction-selector":
		"Apply owner → each selected target; Receive selected incoming definition → owner. Item/Group/Any selector provenance and source/target role are retained. Distinct from produced-item edges and never a second operation.",
	"rule-reference":
		"Group or primitive-root Condition → each referenced Item definition, including group members with authored group metadata. Pattern cells preserve separate occurrences, dx/dy offsets and boardLocal=true; their rich source paths address each exact cell selector. Expected neighbors and query mentions are references, never material supply, production or a claim that a live Pattern matches. Counter queries remain exact-Item only. Lines, Production uses, Outcome sets and leaves use named Condition references.",
	"condition-ruleset":
		"Condition → each embedded group, with its whole-group negation and exact nested source path.",
	"influence-condition":
		"Influence → its gating Condition; Graph does not evaluate runtime activity.",
	"item-counter":
		"Item → its local Counter definition, including unused Counters. Counter identity includes the owning Item UID.",
	"counter-influence":
		"Counter → an ordered Influence reference on min or max. This is an authored bound adjustment, not a computed effective limit.",
	"rule-counter":
		"Group or primitive-root Condition → the Counter definition of each bound Self. The edge retains the comparison, NOT and source path. Dormant Conditions have no Counter edge.",
	"counter-outcome":
		"Outcome owner → the Counter modified on the exact self or queried Item instances. Compact metadata retains the signed counterDelta. This changes existing state and never produces an Item or an acquisition-flow output.",
	"space-outcome": "Outcome owner → affected space.",
	"space-reset-outcome": "Outcome owner → definition used to rebuild the exact target instance.",
	"space-reset-target":
		"Outcome owner → explicit global instance definition targeted by rebuild.",
	"item-space":
		"Outcome owner → explicit Item placement destination: a global Space definition, Previous Space or an Inventory recipe. An explicit Drop position contributes its target Space and coordinates. This does not identify a live room instance.",
	"playlist-outcome":
		"Outcome owner → selected global or named background playlist; a command reference, never a material-production flow.",
	"inventory-space":
		"Item-owned Inventory destination recipe → its initialization space; one structural occurrence per authored Space reference, never a produced room or shared live Inventory.",
	"space-item": "Board space → initially placed item; repeated placements remain separate edges.",
	"space-atmosphere": "Board space → its required reusable Atmosphere definition.",
	"start-space":
		"Initial configuration → current initial space (role=current) and every configured initial space (role=assignment); distinct authored occurrences remain separate.",
};

const operationFilter = GraphOperationsQuerySchema.shape.filter.unwrap().shape;
const [lineTriggers, spaceLifetimeTrigger] = operationFilter.trigger.unwrap().options;
const operationSearchScope = GraphOperationsQuerySchema.shape.search.unwrap().shape.scope;
const [, operationGrouping] = GraphOperationsQuerySchema.shape.aggregate.unwrap().options;

/** Publishes structural schemas and the canonical admission boundary for nonrepresentable refinements. */
export const readGraphSchemaTextFn = () =>
	JSON.stringify({
		nodes: {
			item: "item:<exact item UID>",
			space: "space:<exact space UID>",
			atmosphere: "atmosphere:<exact atmosphere UID>",
			material: "material:<exact Material UID>",
			playlist: "playlist:global or playlist:named:<exact Playlist UID>",
			ruleset: "ruleset:[owner Item UID,local Group UID] (JSON tuple)",
			condition: "condition:[owner Item UID,local Condition UID] (JSON tuple)",
			influence:
				"influence:[owner Item UID,consumer type,consumer UID,value field,local Influence UID] (JSON tuple)",
			counter: "counter:[owner Item UID,local Counter UID] (JSON tuple)",
			destination:
				"destination:previous or destination:inventory:<exact Space UID>; authored recipes, never exact runtime instances",
			start: "start",
			semantics:
				"Every node carries id, kind and a required human-readable title. Inventory destination nodes also carry spaceUid; matching recipes share one runtime Space only on the same exact live owner instance. Exact owners remain on operations and occurrence source paths. Missing authored references remain inspectable. Node identity is distinct from operation identity. Titles travel with references so discovery needs no item lookup just to name an entity.",
		},
		edgeKinds,
		operationKinds: {
			line: "One recipe owned by Production, Interaction, Reaction, Interval or Lifetime. Carries owner, immutable lineUid and title. Bound uses include consumer and executionUid. A Production Line contributes its work duration, visibility and a Default flag derived from the owning Production’s defaultLineUid. Reaction candidate uses preserve their Reaction UID plus Line UID, reactionTitle, reactionConditionUid and authored pool weight with trigger=condition; no duration or Default is fabricated. Interaction candidates identify interaction UID and dragged/target branch, with no fabricated timing or Default. selfItemUids are actual static Self namespaces; counterparty namespaces follow the explicit Item/Group/Any selector. Conditions still belong to the author. Timer uses remain Line operations and expose their ending cause when applicable.",
			interaction:
				"One authored participant-binding header. Carries the rule author as owner, its role as ownership, on, selectorType and the counts of weighted Lines and direct Outcomes for Dragged and Target. The optional target or targetGroup describes the selected counterpart: the receiving Item for Apply or the incoming Item for Receive. Conditions resolve on the author. Exact effects belong to Line or direct branch operations.",
			"interaction-branch":
				"An ordered Outcome sequence for Dragged or Target. Identified by the author, interactionUid and interactionBranch, with exact selfItemUids. Its source addresses the branch. The branch's Available Condition uses its participant as Self, while the header's Available Condition uses the author.",
			reaction:
				"An Item- or Space-owned Reaction's direct Outcome sequence. Identified by owner and reactionUid; carries the local trigger Condition and optional sequence availability.",
			lifetime:
				"The owner's finite duration with a direct Outcome sequence or weighted candidates containing embedded Lines.",
			interval:
				"The owner's recurring interval period and ordered pool of embedded Lines. Each candidate can have its own availability Condition.",
		},
		admission: {
			jsonSchemaComplete: false,
			canonicalValidationKeyword: "x-serakki-canonical-validation",
			canonicalValidation: {
				focusedTools: "tool-input-parser",
				batch: {
					tool: "graph_batch",
					queryPath: "queries[].query",
					errors: "per-entry",
				},
			},
		},
		querySchema: z.toJSONSchema(GraphDiscoveryQuerySchema, {
			io: "input",
		}),
		batchSchema: z.toJSONSchema(GraphBatchQuerySchema, {
			io: "input",
		}),
		operationReadSchema: z.toJSONSchema(GraphOperationReadSchema, {
			io: "input",
		}),
		tools: {
			graph_audit: "Snapshot-native design audits with reasons, counts and pinned pages.",
			graph_search:
				"Find a node by title or identity; returns title, exact node ID and kind.",
			graph_connections:
				"Read direct authored relationships of one node, optionally against an exact counterpart.",
			graph_operations: "List, count or group authored operations without a root node.",
			graph_path: "Find structural paths between two nodes; not gameplay recipes.",
			graph_flow:
				"Find directed authored operation paths with explicit rules and stochastic facts; no gameplay evaluation.",
			graph_traverse:
				"Advanced broad structural exploration across explicitly bounded relationship hops.",
			graph_batch: "Ask 1–8 named focused questions against one immutable snapshot.",
			graph_operations_json:
				"Hydrate only selected operation references at the discovered revision and snapshot.",
		},
		semantics: {
			inputs: "querySchema is the discriminated union for graph_batch entries and backend dispatch. Each focused tool accepts only its matching variant fields with kind omitted. Batch entries are {id, query:{kind, ...focusedFields}}. Unknown fields are rejected. JSON Schema enforces structural and representable conditions; x-serakki-canonical-validation annotations require canonical tool admission. A structural match alone is not proof of valid bound ordering or unique batch query IDs. No generic graph_query tool or compatibility aliases exist.",
			purpose:
				"Unsuffixed discovery tools return compact formatted text. graph_schema_json and graph_operations_json return one JSON document. Discovery never returns authored configuration bodies; hydrate selected operations only after discovering their references.",
			audit: {
				input: "graph_audit requires audit, with optional mode list/count, itemUids, limit, cursor, revision, snapshotId, maxExpansions and timeoutMs. itemUids accepts 1–50 exact authored Item UIDs; omit for the whole project, empty scope is invalid, duplicates are ignored, and unknown UIDs fail. Scope limits audited Items, not relationship context. Cursor binds the normalized UID set. Reports facts, never design correctness or gameplay feasibility. Authored production outputs count regardless of enable flags, chance, weight, quantity, rules or missing participants; Move and Playlist commands count as behavior, not production.",
				kinds: {
					dangling:
						"No authored relationship of any kind and no configured behavior. Bare Lifetime/Interval configuration does not prevent this match. Lines have authored Condition relationships even without inputs or outcomes.",
					"no-producer":
						"No authored operation outputs this Item definition, including fresh-identity Replace. Move of an existing instance and Space placement never suppress this match.",
					"no-usage":
						"No actual line material input or Apply/Receive source/target participation. Mere line/Lifetime/Interval ownership, outputs, references and spaces are not usage.",
					"no-behavior":
						"The Item has no configured Interaction binding, direct timer Outcome sequence or Line with an input or authored Outcome leaf. Drop Self, Counter, Time and Remove count even without a statically known incoming Self definition. Timer-selected Lines contribute their own behavior; bare timer headers and Lines without inputs or Outcome leaves are configuration-only. No rule or availability evaluation.",
					"source-only":
						"Appears in an authored space and has no authored producer. Unassigned spaces count.",
					"reference-only":
						"Has only Rule, Line Condition/Influence or Outcome Condition reference edges and no configured behavior.",
				},
				evidence:
					"Each match reports six independent groups: producer, usage, behavior, configuration-only, reference, space. Counts are distinct operations or distinct spaces, not edge/placement occurrences. Each group carries up to three deterministic sample identities with the full count. Operation samples include authored scalar summaries and exact references for graph_operations_json. Spaces include node identities. configuration-only includes bare Lifetime/Interval headers and Lines without inputs or authored Outcome leaves. Direct timer sequences count as behavior. Further relationships are queryable via graph_operations or graph_connections. List mode exposes the current page of matches with nodeId, reason and facts in structuredContent or on the batch query entry. Count mode returns only the count summary. Both modes expose count and complete in structuredContent, or on the query entry in a batch. An incomplete count is a lower bound.",
				pagination:
					"Audit scans the snapshot item index and pages a frozen result in exact node-ID order. Cursor binds snapshot, audit kind and mode. Continuation does not recompute the analysis. Interrupted scans report lower bounds; retry without cursor and with larger safety bounds for a new scan. limit bounds returned rows, never the analyzed scope; count mode returns no rows. Completed scans have exact totals even while their result pages are truncated.",
			},
			search: `graph_search requires query and optionally nodeKinds (${GraphSearchQuerySchema.shape.nodeKinds.unwrap().element.options.join(", ")}). It searches human titles and node identities with the canonical Studio exact-first Fuse logic; authored Item nodes also use the same title, UID, description and keywords/alias corpus as item_collection. Other node kinds retain title and identity only. Results are relevance-ordered titled identities, including missing referenced nodes. structuredContent.matches contains id, title, kind and missing for each displayed result, with timing when shown. Pass the corresponding same-index call in structuredContent.reads to callTool for pinned graph_connections.`,
			connections:
				"graph_connections requires from, optionally to as an exact direct counterpart. direction defaults both; kinds restricts relationship occurrences. Results are relationship-oriented and may group occurrences belonging to the same authored operation without losing distinct facts. limit counts relationship occurrences, not visual groups. Pages may return Cursor for remaining relationships.",
			operations: `graph_operations has no root node. Combine operationKinds, owner, participant, role, search and filter. Search scopes (${operationSearchScope.removeDefault().options.join(", ")}; defaults to ${operationSearchScope.parse(undefined)}) reuse the Studio exact-first Fuse configuration; matching is fuzzy, not a strict substring predicate, and relevance order persists across pages. Accepted filter fields (${Object.keys(operationFilter).join(", ")}). Filters combine with AND. outcomeType (${operationFilter.outcomeType.unwrap().options.join(", ")}) matches authored Outcomes in sequences or rolls, including disabled or zero-chance branches. interactionBranch (${operationFilter.interactionBranch.unwrap().options.join(", ")}) selects a bound Interaction Line's branch. Condition UIDs are exact and local to the author. Numeric ranges use inclusive gte/lte and exclusive gt/lt. trigger (${[
				...lineTriggers.options,
				spaceLifetimeTrigger.value,
			].join(
				", ",
			)}) identifies a bound Line use. terminationCause describes an authored Lifetime pool. Space owners use space:<UID>, have no Self Item and keep local logic owner-qualified. A missing property never matches, including false. Operations with no edges remain discoverable. Listings return matches with id, title, kind, owner and lineUid for Lines. Same-index reads hydrate each operation on the captured snapshot. Pass a read to callTool. Both arrays preserve display order.`,
			aggregation: `graph_operations.aggregate selects {mode: count} or {mode: group, by: ${operationGrouping.shape.by.options.join("|")}}. The same kind/owner/participant/role/Fuse/scalar filters apply before aggregation. Count returns no operation records. Both aggregation modes expose count and complete in structuredContent, or on the query entry in a batch. Grouping also returns by and the current page of groups as {key,label,count} in display order. Groups are sorted by count descending then exact group key after counting the whole filtered index. Owner groups include title and exact node ID; absent properties form a Not applicable group. Complete counts remain exact even when group pages are truncated. Expansion/timeout interruption yields only explicit lower bounds, no definitive total or stable ranked continuation: retry the original query with larger bounds. Completed grouped scans return snapshot-bound cursors for remaining groups. Aggregation is available unchanged in graph_batch.`,
			participants:
				"Owner always identifies the definition author. Source identifies the dragged participant and target the receiving participant for both interaction headers and their bound Line uses: Apply author is source, Receive author is target, and the opposite role expands the explicit Item/Group/Any selector. Inputs identify material providers, outputs identify authored outcome participation, and reference identifies a Condition Rule query, a definition Condition, a Production Condition/Influence or an Outcome set/leaf Condition. An output match may be Move of an existing instance, not production; inspect its edge kind before answering how to obtain an Item. Participant/role filters include occurrence-level match evidence: titled input with quantity, consume/reserve, distance; output with quantity or Move step/contact; Move target reference with the exact Item identity, selector type and group when present; source, target or reference with its exact relationship kind and gate field. Repeated and alternative outcomes remain separate; exclusive outcomes are never summed.",
			path: "graph_path requires from and to. It finds structural/topological paths, not gameplay recipes or proof of runtime feasibility. With direction both (default), a path can pass through a shared producer, consumer or owner. Ordered steps preserve authored edge direction even when traversed backwards. maxDepth counts relationship hops; kinds applies at every hop. A same-node query returns only the zero-hop identity, never a return cycle.",
			flow: `graph_flow requires from and to. Each directed step binds sources and output occurrences to the same authored operation. Bound Line steps add the owner Interval period or Lifetime duration with a snapshot-bound operation reference when configured. Production uses expose their own authored duration. operationKinds selects from ${GraphFlowQuerySchema.shape.operationKinds.unwrap().element.options.join(", ")}; maxDepth counts operation steps. Rule references, shared-owner proximity and reversed production edges are not steps. Disabled operations, zero-chance rolls, zero-quantity outcomes and missing references remain inspectable. No availability, inventory, consumption, co-product compatibility or rule evaluation occurs. Facts expose actual scoped rules and conditions, flags, inputs/costs, selected set weight and alternative position, roll type/chance and output quantity/placement. Values are authored, not a computed path probability. Other branches can be hydrated using the operation reference. Paths are shortest first with stable occurrence order, never repeat a node and have no continuation cursor. Same-node queries return zero steps. Space and Space-reset outputs are terminal steps; Start/space placement and receiver-to-space transport are not transformations. No match after complete exploration means no simple authored path in the selected scope; interrupted absence remains unknown. It says nothing about gameplay feasibility.`,
			traverse:
				"graph_traverse is advanced broad structural exploration, not operation listing, a path or an operation flow. It requires from and defaults to direction out and depth 1. Depth above one requires an explicit nonempty kinds list to avoid accidental unrestricted expansion. maxDepth counts relationship hops; edge directions remain authored even during reverse exploration.",
			direction:
				"Connections/path default both, traverse defaults out. Choose out or in explicitly where appropriate. Every displayed relationship retains authored from/to direction. Interaction-selector is Apply author → selected target or Receive selected source → author, not production. An empty kinds list selects no relationships where accepted.",
			text: "Titles are primary. Exact node IDs, short opaque operation references, line UIDs, revision, snapshot and compact Cursor tokens remain reusable. Ordinary identities are bare, for example Puppy [item:puppy]. Only identities containing whitespace, delimiters or control characters use lossless JSON string quoting; decode those quoted values before reuse. Internal edge IDs are never printed. No internal node/edge storage tables are rendered.",
			timing: "Authored seconds are exact, without rounding: Production-use runtimeSeconds; Lifetime durationSeconds and Interval intervalSeconds; item node lifetimeSeconds and intervalSeconds. Missing timing stays absent. Text uses seconds; operation hydration retains authored milliseconds. Time filters accept only runtimeSeconds, intervalSeconds and durationSeconds; numeric bounds use gte/lte/gt/lt. Hydrated operation bodies retain their canonical authored units. runtimeSeconds stays the authored base duration; bound Influences are separate references. No effective runtime or path duration is calculated.",
			metadata:
				"Line summaries and compact edges retain outcomeForm=sequence, roll or roll-set: sequence has direct ordered outcomes, roll has ordered rolls, and roll-set has weighted alternatives containing a sequence or rolls. A direct timer sequence or weighted Outcome alternative can carry an optional availability gate. A root sequence has no authored roll or set identity. Hydration preserves that exact authored root for writes. Compact edge metadata omits source paths, set/roll IDs and indices, outcome indices and rule bookkeeping. It preserves meaningful scalar facts: conditionField, outcomeConditionField, zero-based influenceIndex, primitive/group NOT, quantity, consume/reserve, distance, input index, participant role, probability, alternatives, board-local semantics and space position. Line summaries and filters expose definition availableConditionUid and Production-use visibleConditionUid, plus reactionConditionUid for a Reaction trigger. Reaction candidate uses expose reactionTitle, authored pool weight and trigger=condition without timing or Default. Logic UIDs are Item-local: combine UID filters with the exact operation owner, and reuse complete graph node IDs verbatim. Graph never evaluates these Conditions. Move target references belong directly to the Outcome; Graph contains no runtime route, saved pool lock or selected target. Lock has an owner-qualified lock-unlock-condition reference at an authored unlock path; missing unlock means a permanent lock and adds no reference; this is neither an eligibility gate nor an Item output. Flow evidence additionally identifies its selected set/roll/outcome positions and named Condition gates. Full alternative branches remain in operation hydration.",
			navigation:
				"Operation references are short, opaque and bound to the captured snapshot. Pass them unchanged in graph_operations_json.operationIds; never decode them or submit internal tuple IDs. Use item_section_read for an exact Production or Reaction. The owning record contains its complete recipes. For an embedded timer Line use section interval.lines or lifetime.lines and its Line UID. For a direct timer use its interval or lifetime section without a UID. Summaries carry human names and exact node identities for owners and relevant participants.",
			results:
				"status yes means a match was found; no means the selected scope was exhausted without a match; unknown means incomplete exploration found none. Inspect truncated and reasons even when status is yes, because omitted alternatives may exist. Depth, result, expansion and timeout limits can make search incomplete; partial absence is not proof of no relationship or no flow.",
			limits: "Flow result limit defaults 5; other result limits default 50. Maximum 200 for both, with the same defaults in graph_batch. Path/flow depth defaults 5, traverse depth 1; depth maximum 12. Expansion defaults 10000, maximum 100000; cooperative timeout defaults 1000 ms, maximum 5000 ms. Search only exposes result bounds; connections are direct. Limit counts relationships for connections/traverse, operations for listing or groups for grouping (count ignores result limit), nodes for search, paths for path and transformation sequences for flow. Paths and flows may contain up to maxDepth steps per result. Timeout excludes synchronous snapshot compilation, index lookups, Fuse search and scalar candidate filtering; it is not an end-to-end deadline.",
			continuation:
				"Connections, operations and audits may return structuredContent.continue with a compact cursor, filters and snapshot pins. Pass it to callTool. Tokens bind snapshot, normalized filters, aggregation mode/group key and continuation position. The session retains at most 1024 issued continuations in FIFO order. On GRAPH_CURSOR_EXPIRED, pass structuredContent.restart to callTool to start the same query from page one with its filters and limit on the snapshot captured for the failed call. In a batch, restart is local to the affected query and uses the batch snapshot pins. Unknown cursors and retained cursors with mismatched filters fail query admission. A page with no match but remaining scan is unknown.",
			revision:
				"Successful focused discovery, batch and hydration responses include projectId, revision and snapshotId in structuredContent, even without navigation. Optional revision/snapshotId pin discovery; hydration requires both. Snapshot identity detects external content changes even with an unchanged revision. On STALE_GRAPH_SNAPSHOT, discovery returns structuredContent.restart for callTool with the same filters and budgets and without the stale revision, snapshotId or cursor. Session-local tokens expire on graph session restart; rediscover then.",
			missingNodes:
				"GRAPH_NODE_NOT_FOUND includes exact missingNodeIds and reusable graph_search calls in structuredContent.reads. A search uses the captured snapshot, and a recognized node kind scopes the results. In a batch these fields belong to the failing query entry. Existing nodes that mark a missing authored reference remain inspectable.",
			batch: "graph_batch captures one immutable snapshot and accepts 1–8 uniquely named focused queries. Each query object is admitted separately, so invalid fields produce a readable code, field path and reason for that query, with at most ten validation issues and an explicit remainder count. Text renders shared project/revision/snapshot once, then one query-ID section with that query's audit/discovery presentation, status, truncation, reasons, continuation and match evidence. structuredContent.queries contains every query in input order with id, status, truncated and reasons. Failed entries include error with reason and message. Successful searches and operation listings add matches and same-index reads pinned by revision and snapshotId. Searches lead to graph_connections. Operation listings lead to graph_operations_json. Internally deduplicated storage never appears as tables. One query's failure or truncation does not contaminate siblings. Batch-level stale pins fail before any query runs and return a restart without top-level or valid nested pins/cursors. A stale subquery returns code and restart under its query ID in structuredContent.queries.",
			hydration:
				"graph_operations_json requires revision and snapshotId and reads only 1–20 selected operation references. It returns canonical operation configurations, deduplicates repeated references and reports missing ones. On STALE_GRAPH_SNAPSHOT, repeat discovery for current operation references and pins. items_json returns complete Items with an authoring token. Graph discovery and hydration use their own revision and snapshotId.",
		},
		examples: [
			{
				tool: "graph_operations",
				arguments: {
					filter: {
						outcomeType: "move",
					},
				},
			},
			{
				tool: "graph_operations",
				arguments: {
					filter: {
						runtimeSeconds: {
							gte: 30,
							lt: 120,
						},
					},
				},
			},
			{
				tool: "graph_audit",
				arguments: {
					audit: "dangling",
				},
			},
			{
				tool: "graph_audit",
				arguments: {
					audit: "dangling",
					mode: "count",
				},
			},
			{
				tool: "graph_audit",
				arguments: {
					audit: "source-only",
				},
			},
			{
				tool: "graph_flow",
				arguments: {
					from: "item:A",
					to: "item:C",
				},
			},

			{
				tool: "graph_operations",
				arguments: {
					operationKinds: [
						"interaction",
					],
					aggregate: {
						mode: "count",
					},
				},
			},
			{
				tool: "graph_operations",
				arguments: {
					operationKinds: [
						"interaction",
					],
					aggregate: {
						mode: "group",
						by: "owner",
					},
					limit: 10,
				},
			},
			{
				tool: "graph_operations",
				arguments: {
					operationKinds: [
						"line",
					],
					aggregate: {
						mode: "group",
						by: "lineTitle",
					},
				},
			},
			{
				tool: "graph_search",
				arguments: {
					query: "Candle",
					nodeKinds: [
						"item",
					],
				},
			},
			{
				tool: "graph_search",
				arguments: {
					query: "item author alias",
					nodeKinds: [
						"item",
					],
				},
			},
			{
				tool: "graph_connections",
				arguments: {
					from: "start",
					direction: "out",
					kinds: [
						"start-space",
					],
				},
			},
			{
				tool: "graph_connections",
				arguments: {
					from: "item:candle",
					direction: "in",
					kinds: [
						"line-item-outcome",
						"replace-outcome",
					],
				},
			},
			{
				tool: "graph_operations",
				arguments: {
					operationKinds: [
						"line",
					],
					search: {
						text: "Digest",
						scope: "title",
					},
					filter: {
						trigger: "clock-interval",
						availableConditionUid: "available",
						weight: {
							gt: 15,
						},
					},
				},
			},
			{
				tool: "graph_operations",
				arguments: {
					operationKinds: [
						"interaction",
					],
					participant: "item:puppy",
					role: "target",
				},
			},
			{
				tool: "graph_path",
				arguments: {
					from: "item:unlit-candle",
					to: "item:candle",
					direction: "both",
				},
			},
			{
				tool: "graph_flow",
				arguments: {
					from: "item:unlit-candle",
					to: "item:candle",
					maxDepth: 5,
				},
			},
			{
				tool: "graph_traverse",
				arguments: {
					from: "item:candle",
					maxDepth: 2,
					kinds: [
						"line-material",
						"line-item-outcome",
					],
				},
			},
			{
				tool: "graph_batch",
				arguments: {
					queries: [
						{
							id: "puppy-interactions",
							query: {
								kind: "operations",
								operationKinds: [
									"interaction",
								],
								participant: "item:puppy",
								role: "target",
							},
						},
						{
							id: "candle-flow",
							query: {
								kind: "flow",
								from: "item:unlit-candle",
								to: "item:candle",
							},
						},
					],
				},
			},
			{
				tool: "graph_operations_json",
				arguments: {
					revision: 42,
					snapshotId: "<returned snapshotId>",
					operationIds: [
						"<selected opaque operation reference>",
					],
				},
			},
		],
	});
