import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { escapeJsonLineSeparatorsFn } from "~/game-config-diagnostic/fn/escapeJsonLineSeparatorsFn";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { match, P } from "ts-pattern";
import { GraphDiscoveryQuerySchema } from "~/graph/schema/GraphDiscoveryQuerySchema";
import type { GraphBatchQuerySchema } from "~/graph/schema/GraphBatchQuerySchema";
import type { GraphBatchResult } from "~/graph/type/GraphBatchResult";
import type { GraphDiscoveryEdge } from "~/graph/type/GraphDiscoveryEdge";
import type { GraphDiscoveryMatch } from "~/graph/type/GraphDiscoveryMatch";
import type { GraphDiscoveryNode } from "~/graph/type/GraphDiscoveryNode";
import type { GraphDiscoveryOperation } from "~/graph/type/GraphDiscoveryOperation";
import type { GraphDiscoveryResult } from "~/graph/type/GraphDiscoveryResult";

type Query = {
	readonly kind: GraphDiscoveryQuerySchema.Type["kind"];
	readonly from?: string;
};
type NodeLabelFn = (id: string) => string;

// Ordinary identities copy directly; unusual delimiters or controls use a lossless JSON string literal.
const identityFn = (id: string): string =>
	/^[\p{L}\p{N}_.:@/-]+$/u.test(id) ? id : escapeJsonLineSeparatorsFn(JSON.stringify(id));
const titleFn = (title: string): string =>
	escapeJsonLineSeparatorsFn(JSON.stringify(title)).slice(1, -1);
const nodeLabelFn = (nodes: ReadonlyMap<string, GraphDiscoveryNode>, id: string): string => {
	const node = nodes.get(id);
	return `${titleFn(node?.title ?? id)} [${identityFn(id)}]${node?.missing ? " (missing)" : ""}`;
};
const headerFn = (
	result: Pick<GraphDiscoveryResult, "projectId" | "revision" | "snapshotId">,
): string =>
	`Project: ${identityFn(result.projectId)}\nRevision: ${result.revision}\nSnapshot: ${identityFn(result.snapshotId)}`;
const statusFn = (
	result: Pick<
		GraphDiscoveryResult,
		"status" | "truncated" | "reasons" | "expansions" | "nextCursor"
	>,
): string =>
	[
		`Status: ${result.status}; truncated: ${result.truncated}; expansions: ${result.expansions}`,
		...(result.reasons.length === 0
			? []
			: [
					`Reasons: ${result.reasons.join(", ")}`,
				]),
		...(result.nextCursor === undefined
			? []
			: [
					`Cursor: ${identityFn(result.nextCursor)}`,
				]),
	].join("\n");

const readConditionIdFn = (owner: string, uid: string): string =>
	readGraphLogicIdFn({
		kind: "condition",
		uid,
		...(owner.startsWith("space:")
			? {
					ownerSpaceUid: owner.slice("space:".length),
				}
			: {
					ownerItemUid: owner.slice("item:".length),
				}),
	});

const operationDetailsFn = (
	operation: GraphDiscoveryOperation,
	labelFn: NodeLabelFn,
): readonly string[] => [
	...match(operation)
		.with(
			{
				kind: "line",
			},
			(line) => [
				`line=${titleFn(line.title)}`,
				`lineUid=${identityFn(line.lineUid)}`,
				...(line.interactionUid === undefined
					? []
					: [
							`interactionUid=${identityFn(line.interactionUid)}`,
							`branch=${line.interactionBranch}`,
							`Self=${line.selfItemUids === undefined ? "exact incoming Item" : line.selfItemUids.map((uid) => labelFn(`item:${uid}`)).join(" | ")}`,
						]),
				...(line.consumer === undefined
					? []
					: [
							`consumer=${line.consumer}`,
						]),
				...(line.reactionTitle === undefined
					? []
					: [
							`reaction=${titleFn(line.reactionTitle)}`,
						]),
				...(line.reactionConditionUid === undefined
					? []
					: [
							`rising-edge Condition=${labelFn(
								readConditionIdFn(line.owner, line.reactionConditionUid),
							)}`,
						]),
				...(line.executionUid === undefined
					? []
					: [
							`executionUid=${identityFn(line.executionUid)}`,
						]),
				...(line.runtimeSeconds === undefined
					? []
					: [
							`runtimeSeconds=${line.runtimeSeconds}`,
						]),
				...(line.default === undefined
					? []
					: [
							`default=${line.default}`,
						]),
				...(line.trigger === undefined
					? []
					: [
							`trigger=${line.trigger}`,
						]),
				...(line.terminationCause === undefined
					? []
					: [
							`terminationCause=${line.terminationCause}`,
						]),
				...(line.weight !== undefined
					? [
							`weight=${line.weight}`,
						]
					: []),
				...(line.visibleConditionUid === undefined
					? []
					: [
							`visible Condition=${labelFn(readConditionIdFn(line.owner, line.visibleConditionUid))}`,
						]),
				...(line.availableConditionUid === undefined
					? []
					: [
							`available Condition=${labelFn(readConditionIdFn(line.owner, line.availableConditionUid))}`,
						]),
				...(line.interactionAvailableConditionUid === undefined
					? []
					: [
							`interaction available Condition=${labelFn(readConditionIdFn(line.owner, line.interactionAvailableConditionUid))}`,
						]),
				`outcomes=${line.hasOutcomes}`,
				...(line.outcomeForm === undefined
					? []
					: [
							`outcomeForm=${line.outcomeForm}`,
						]),
			],
		)
		.with(
			{
				kind: "interaction",
			},
			(interaction) => [
				`on=${interaction.on}`,
				...(interaction.availableConditionUid === undefined
					? []
					: [
							`available Condition=${labelFn(readConditionIdFn(interaction.owner, interaction.availableConditionUid))}`,
						]),
				`draggedLines=${interaction.draggedLineCount}`,
				`targetLines=${interaction.targetLineCount}`,
				...(interaction.draggedOutcomeCount === undefined
					? []
					: [
							`draggedOutcomes=${interaction.draggedOutcomeCount}`,
						]),
				...(interaction.targetOutcomeCount === undefined
					? []
					: [
							`targetOutcomes=${interaction.targetOutcomeCount}`,
						]),
				`ownership=${interaction.ownership}`,
				`additional outcomes=${interaction.hasOutcomes}`,
			],
		)
		.with(
			{
				kind: "interaction-branch",
			},
			(branch) => [
				`on=${branch.on}`,
				`branch=${branch.interactionBranch}`,
				`interactionUid=${identityFn(branch.interactionUid)}`,
				`Self=${branch.selfItemUids.map((uid) => labelFn(`item:${uid}`)).join(" | ") || "no matching Item definition"}`,
				`outcomeForm=${branch.outcomeForm}`,
				...(branch.availableConditionUid === undefined
					? []
					: [
							`available Condition=${labelFn(readConditionIdFn(branch.owner, branch.availableConditionUid))}`,
						]),
				...(branch.interactionAvailableConditionUid === undefined
					? []
					: [
							`interaction available Condition=${labelFn(readConditionIdFn(branch.owner, branch.interactionAvailableConditionUid))}`,
						]),
			],
		)
		.with(
			{
				kind: "reaction",
			},
			(reaction) => [
				`reactionUid=${identityFn(reaction.reactionUid)}`,
				`trigger Condition=${labelFn(readConditionIdFn(reaction.owner, reaction.reactionConditionUid))}`,
				"outcomeForm=sequence",
				...(reaction.availableConditionUid === undefined
					? []
					: [
							`available Condition=${labelFn(readConditionIdFn(reaction.owner, reaction.availableConditionUid))}`,
						]),
			],
		)
		.with(
			{
				kind: "lifetime",
			},
			(lifetime) => [
				`durationSeconds=${lifetime.durationSeconds}`,
			],
		)
		.with(
			{
				kind: "interval",
			},
			(interval) => [
				`intervalSeconds=${interval.intervalSeconds}`,
			],
		)
		.exhaustive(),
	`operationId=${identityFn(operation.id)}`,
];

const operationRowFn = (operation: GraphDiscoveryOperation, labelFn: NodeLabelFn): string => {
	const subject = match(operation)
		.with(
			{
				kind: "interaction",
			},
			(interaction) => {
				const selector = match(interaction)
					.with(
						{
							selectorType: "any",
						},
						() => "Any",
					)
					.with(
						{
							targetGroup: P.string,
						},
						({ targetGroup }) => `Group ${titleFn(targetGroup)}`,
					)
					.with(
						{
							target: P.string,
						},
						({ target }) => labelFn(target),
					)
					.otherwise(() => "missing selector");
				return `${labelFn(interaction.owner)} ${interaction.on === "apply" ? "applies to" : "receives from"} ${selector}`;
			},
		)
		.otherwise((operation) => labelFn(operation.owner));
	return `- ${operation.kind}: ${subject}; ${operationDetailsFn(operation, labelFn).join("; ")}`;
};

const edgeDetailsFn = (
	edge: GraphDiscoveryEdge,
	operation: GraphDiscoveryOperation | undefined,
	labelFn: NodeLabelFn,
): string => {
	const metadata = Object.entries(edge.metadata).map(([key, value]) => {
		const encoded = match([
			key,
			value,
		])
			.with(
				[
					"pointUid",
					P.select(P.string),
				],
				identityFn,
			)
			.with(
				[
					P._,
					P.select(P.string),
				],
				titleFn,
			)
			.otherwise(() => value);
		return `${key}=${encoded}`;
	});
	const note = match(edge.kind)
		.with(
			"drop-target",
			() =>
				"Drop target: reference only; complete quantity placement precedes at most the first new Item Interaction",
		)
		.with(
			"order-outcome",
			() => "Order: one ordinary queue intent; nearest accepting candidate",
		)
		.with("move-target", () => "authored target selector; no route evaluation")
		.with(
			"move-outcome",
			() => "one neighboring step/contact on existing instance; not production",
		)
		.with("remove-outcome", () => "removes exact Self; not production")
		.otherwise(() => undefined);
	if (note !== undefined) metadata.push(note);
	if (operation !== undefined) {
		if (operation.owner !== edge.from && operation.owner !== edge.to)
			metadata.push(`owner=${labelFn(operation.owner)}`);
		if (operation.kind === "interaction") {
			for (const [role, id] of [
				[
					"target",
					operation.target,
				],
			] as const)
				if (id !== undefined && id !== edge.from && id !== edge.to)
					metadata.push(`${role}=${labelFn(id)}`);
		}
		metadata.push(...operationDetailsFn(operation, labelFn));
	} else if (edge.operationId !== undefined)
		metadata.push(`operationId=${identityFn(edge.operationId)}`);
	return metadata.join("; ");
};

const quantityFn = (min: number | undefined, max: number | undefined): string => {
	if (min === undefined || max === undefined) return "";
	if (min === max) return ` ×${min}`;
	return ` ×${min}–${max}`;
};

const matchRowFn = (evidence: GraphDiscoveryMatch, labelFn: NodeLabelFn): string => {
	const {
		quantity: exactQuantity,
		quantityMin,
		quantityMax,
		...metadata
	} = evidence.metadata ?? {};
	const quantity =
		exactQuantity === undefined ? quantityFn(quantityMin, quantityMax) : ` ×${exactQuantity}`;
	const details = [
		...(evidence.edgeKind === undefined
			? []
			: [
					evidence.edgeKind,
				]),
		...Object.entries(metadata).map(
			([key, value]) => `${key}=${typeof value === "string" ? titleFn(value) : value}`,
		),
		...(evidence.edgeKind === "move-outcome"
			? [
					"moves existing instance; not production",
				]
			: []),
	];
	const role = evidence.role === "reference" ? "references" : evidence.role;
	return `  ${role}: ${labelFn(evidence.nodeId)}${quantity}${details.length === 0 ? "" : `; ${details.join("; ")}`}`;
};

const aggregationTextFn = (
	aggregation: NonNullable<GraphDiscoveryResult["aggregation"]>,
): string => {
	const count = aggregation.complete
		? `${aggregation.count}`
		: `≥${aggregation.count} (incomplete; total unknown)`;
	if (aggregation.mode === "count") return `Count: ${count}`;
	return [
		`Count: ${count}; grouped by ${aggregation.by}`,
		...aggregation.groups.map((group) => {
			const label =
				aggregation.by === "owner" && group.key !== null
					? `${titleFn(group.label)} [${identityFn(group.key)}]`
					: titleFn(group.label);
			return `- ${label}: ${aggregation.complete ? "" : "≥"}${group.count}`;
		}),
	].join("\n");
};

const bodyFn = (result: GraphDiscoveryResult, query: Query): string => {
	if (result.aggregation !== undefined) return aggregationTextFn(result.aggregation);
	const nodes = new Map(
		result.nodes.map((node) => [
			node.id,
			node,
		]),
	);
	const operations = new Map(
		result.operations.map((operation) => [
			operation.id,
			operation,
		]),
	);
	const labelFn = (id: string) => nodeLabelFn(nodes, id);
	const shownOperations = new Set<string>();
	const edgeRowFn = (edge: GraphDiscoveryEdge, start = edge.from, end = edge.to): string => {
		const arrow =
			edge.from === start && edge.to === end ? `--${edge.kind}-->` : `<--${edge.kind}--`;
		const operation =
			edge.operationId === undefined || shownOperations.has(edge.operationId)
				? undefined
				: operations.get(edge.operationId);
		if (edge.operationId !== undefined) shownOperations.add(edge.operationId);
		return `${labelFn(start)} ${arrow} ${labelFn(end)}; ${edgeDetailsFn(edge, operation, labelFn)}`;
	};
	return match(query.kind)
		.with("audit", () => {
			const audit = result.audit;
			if (audit === undefined) return "";
			const prefix = audit.complete ? "" : "≥";
			return [
				`Audit matches: ${prefix}${audit.count}${audit.complete ? "" : " (incomplete; total unknown)"}`,
				...audit.matches.flatMap((entry) => [
					`- ${labelFn(entry.nodeId)} — ${titleFn(entry.reason)}`,
					...entry.facts.flatMap((fact) => {
						if (fact.kind === "space")
							return [
								`  Spaces: ${fact.count}${fact.count > fact.nodeIds.length ? ` (showing ${fact.nodeIds.length})` : ""}${fact.nodeIds.length === 0 ? "" : `; ${fact.nodeIds.map(labelFn).join(", ")}`}`,
							];
						return [
							`  ${fact.kind} operations: ${fact.count}${fact.count > fact.operationIds.length ? ` (showing ${fact.operationIds.length}; query graph_operations for more)` : ""}`,
							...fact.operationIds.map((id) => {
								const operation = operations.get(id);
								return `    ${operation === undefined ? `operationId=${identityFn(id)}` : operationRowFn(operation, labelFn)}`;
							}),
						];
					}),
				]),
			].join("\n");
		})
		.with("operations", () => {
			const matchesByOperation = new Map<string, GraphDiscoveryMatch[]>();
			for (const evidence of result.matches ?? []) {
				const matches = matchesByOperation.get(evidence.operationId) ?? [];
				matches.push(evidence);
				matchesByOperation.set(evidence.operationId, matches);
			}
			return result.operations
				.flatMap((operation) => [
					operationRowFn(operation, labelFn),
					...(matchesByOperation.get(operation.id) ?? []).map((evidence) =>
						matchRowFn(evidence, labelFn),
					),
				])
				.join("\n");
		})
		.with("search", () =>
			result.nodes
				.map((node) =>
					[
						`- ${labelFn(node.id)}; kind=${node.kind}`,
						...(node.intervalSeconds === undefined
							? []
							: [
									`intervalSeconds=${node.intervalSeconds}`,
								]),
						...(node.lifetimeSeconds === undefined
							? []
							: [
									`lifetimeSeconds=${node.lifetimeSeconds}`,
								]),
					].join("; "),
				)
				.join("\n"),
		)
		.with("flow", () => {
			if ((result.flows?.length ?? 0) === 0)
				return result.truncated
					? "No flow found within the search bounds; existence remains unknown."
					: "No authored transformation flow exists in the selected operation scope.";
			return [
				"Authored operation paths; gameplay rules and stochastic choices are reported, not evaluated.",
				...(result.flows ?? []).map((flow, index) =>
					[
						`Flow ${index + 1}${flow.steps.length === 0 ? `: ${flow.nodes.map(labelFn).join(" → ")} (same node; no transformation)` : ":"}`,
						...flow.steps.flatMap((step, stepIndex) => [
							`  ${stepIndex + 1}. ${labelFn(step.from)} → ${labelFn(step.to)}; via ${step.kind}; role=${step.evidence.fromRole}; output=${step.evidence.output}; operationId=${identityFn(step.operationId)}`,
							`     owner: ${labelFn(step.owner)}`,
							`     participants: ${step.evidence.participants.map(labelFn).join(", ")}`,
							...(step.evidence.scheduling === undefined
								? []
								: [
										`     Scheduling: ${match(step.evidence.scheduling)
											.with(
												{
													kind: "interval",
												},
												(value) =>
													`Interval; intervalSeconds=${value.intervalSeconds}`,
											)
											.with(
												{
													kind: "lifetime",
												},
												(value) =>
													`Lifetime; durationSeconds=${value.durationSeconds}`,
											)
											.exhaustive()}; operationId=${identityFn(step.evidence.scheduling.operationId)}`,
									]),
							...step.evidence.facts.map(
								(fact) => `     ${readSingleLineValueFn(fact)}`,
							),
						]),
					].join("\n"),
				),
			].join("\n\n");
		})
		.with("path", () => {
			const edges = new Map(
				result.edges.map((edge) => [
					edge.id,
					edge,
				]),
			);
			return result.paths
				.map((path, index) =>
					[
						`Path ${index + 1}${path.edges.length === 0 ? `: ${path.nodes.map(labelFn).join(" → ")} (zero hops)` : ":"}`,
						...path.edges.map((id, hop) => {
							const edge = edges.get(id);
							return `  ${hop + 1}. ${edge === undefined ? `${labelFn(path.nodes[hop])} → ${labelFn(path.nodes[hop + 1])}; relationship unavailable` : edgeRowFn(edge, path.nodes[hop], path.nodes[hop + 1])}`;
						}),
					].join("\n"),
				)
				.join("\n\n");
		})
		.with("connections", () => {
			const grouped = new Map<string, GraphDiscoveryEdge[]>();
			for (const edge of result.edges) {
				const key = edge.operationId ?? edge.id;
				const group = grouped.get(key) ?? [];
				group.push(edge);
				grouped.set(key, group);
			}
			return (
				[
					...grouped.values(),
				]
					.flatMap((edges) => {
						const operation = operations.get(edges[0].operationId ?? "");
						if (edges.length === 1 || operation === undefined)
							return edges.map((edge) => `- ${edgeRowFn(edge)}`);
						return [
							operationRowFn(operation, labelFn),
							...edges.map(
								(edge) =>
									`  ${labelFn(edge.from)} --${edge.kind}--> ${labelFn(edge.to)}; ${edgeDetailsFn(
										{
											...edge,
											operationId: undefined,
										},
										undefined,
										labelFn,
									)}`,
							),
						];
					})
					.join("\n") || (query.from === undefined ? "" : labelFn(query.from))
			);
		})
		.with(
			"traverse",
			() =>
				result.edges.map((edge) => `- ${edgeRowFn(edge)}`).join("\n") ||
				(query.from === undefined ? "" : labelFn(query.from)),
		)
		.exhaustive();
};

export namespace readGraphDiscoveryTextFn {
	export type Input =
		| {
				readonly type: "single";
				readonly result: GraphDiscoveryResult;
				readonly query: Query;
		  }
		| {
				readonly type: "batch";
				readonly result: GraphBatchResult;
				readonly queries: GraphBatchQuerySchema.Type["queries"];
		  };
}

/** Formats discovery on one snapshot; batch entries dereference the same canonical result tables. */
export const readGraphDiscoveryTextFn = (input: readGraphDiscoveryTextFn.Input): string => {
	if (input.type === "single")
		return [
			headerFn(input.result),
			statusFn(input.result),
			bodyFn(input.result, input.query),
		]
			.filter((part) => part.length > 0)
			.join("\n");
	const { result, queries: requests } = input;
	const requested = new Map(
		requests.map((request) => [
			request.id,
			request.query,
		]),
	);
	const nodesById = new Map(
		result.nodes.map((node) => [
			node.id,
			node,
		]),
	);
	const operationsById = new Map(
		result.operations.map((operation) => [
			operation.id,
			operation,
		]),
	);
	const edgesById = new Map(
		result.edges.map((edge) => [
			edge.id,
			edge,
		]),
	);
	const sections = result.queries.map((query) => {
		const parsed = GraphDiscoveryQuerySchema.safeParse(requested.get(query.id));
		const body =
			parsed.success && query.error === undefined
				? bodyFn(
						{
							projectId: result.projectId,
							revision: result.revision,
							snapshotId: result.snapshotId,
							status: query.status,
							truncated: query.truncated,
							reasons: query.reasons,
							expansions: query.expansions,
							nodes: query.nodeIds.flatMap((id) => {
								const node = nodesById.get(id);
								return node === undefined
									? []
									: [
											node,
										];
							}),
							edges: query.edgeIds.flatMap((id) => {
								const edge = edgesById.get(id);
								return edge === undefined
									? []
									: [
											edge,
										];
							}),
							operations: query.operationIds.flatMap((id) => {
								const operation = operationsById.get(id);
								return operation === undefined
									? []
									: [
											operation,
										];
							}),
							matches: query.matches,
							paths: query.paths,
							flows: query.flows,
							aggregation: query.aggregation,
							audit: query.audit,
						},
						parsed.data,
					)
				: "";
		return [
			`Query: ${identityFn(query.id)}`,
			statusFn(query),
			...(query.error === undefined
				? []
				: [
						`Error: ${query.error.reason}\n${query.error.message
							.split("\n")
							.map((line) => `  ${readSingleLineValueFn(line)}`)
							.join("\n")}`,
					]),
			body,
		]
			.filter((part) => part.length > 0)
			.join("\n");
	});
	return [
		headerFn(result),
		...sections,
	].join("\n\n");
};
