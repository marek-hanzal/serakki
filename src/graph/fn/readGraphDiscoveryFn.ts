import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { match, P } from "ts-pattern";
import type { GraphEdge } from "~/graph/type/GraphEdge";
import type { GraphNode } from "~/graph/type/GraphNode";
import type { GraphOperationParticipant } from "~/graph/type/GraphOperationParticipant";
import type { GraphResult } from "~/graph/type/GraphResult";
import { readGraphDiscoveryNodeFn } from "~/graph/fn/readGraphDiscoveryNodeFn";
import type { GraphDiscoveryEdge } from "~/graph/type/GraphDiscoveryEdge";
import type { GraphDiscoveryOperation } from "~/graph/type/GraphDiscoveryOperation";
import type { GraphDiscoveryMatch } from "~/graph/type/GraphDiscoveryMatch";
import type { GraphDiscoveryResult } from "~/graph/type/GraphDiscoveryResult";

const readEdgeFn = (edge: GraphEdge): GraphDiscoveryEdge => {
	const annotations = edge.annotations;
	const input = annotations.input;
	const quantityMetadata = match({
		kind: edge.kind,
		input,
		outcome: annotations.outcome,
	})
		.with(
			{
				kind: "line-material",
				input: {
					type: "materials",
				},
			},
			({ input }) => ({
				quantity: input.quantity,
			}),
		)
		.with(
			{
				kind: P.union(
					"line-item-outcome",
					"interval-item-outcome",
					"interaction-item-outcome",
					"lifetime-item-outcome",
					"reaction-item-outcome",
				),
				outcome: {
					type: "item",
					subject: "item",
				},
			},
			({ outcome }) => ({
				quantityMin: outcome.quantity.min,
				quantityMax: outcome.quantity.max,
			}),
		)
		.otherwise(() => ({}));
	// Enclosing outcome guards are not outputs.
	const distance = match({
		kind: edge.kind,
		input,
		outcome: annotations.outcome,
	})
		.with(
			{
				kind: "line-material",
				input: {
					type: "materials",
				},
			},
			({ input }) => input.query.distance,
		)
		.with(
			{
				kind: "counter-input",
				input: {
					type: "counter",
					target: {
						type: "query",
					},
				},
			},
			({ input }) => input.target.distance,
		)
		.with(
			{
				kind: "drop-target",
				outcome: {
					type: "item",
					subject: "item",
					target: {
						type: "query",
					},
				},
			},
			({ outcome }) => outcome.target.query.distance,
		)
		.with(
			{
				kind: "order-outcome",
				outcome: {
					type: "order",
					target: {
						type: "query",
					},
				},
			},
			({ outcome }) => outcome.target.distance,
		)
		.with(
			{
				kind: "counter-outcome",
				outcome: {
					type: "counter",
					target: {
						type: "query",
					},
				},
			},
			({ outcome }) => outcome.target.distance,
		)
		.with(
			{
				kind: "move-outcome",
			},
			() => undefined,
		)
		.otherwise(() => annotations.condition?.query.distance);
	return {
		id: edge.id,
		from: edge.from,
		to: edge.to,
		kind: edge.kind,
		...(edge.operationId === undefined
			? {}
			: {
					operationId: edge.operationId,
				}),
		metadata: {
			...(annotations.patternCell === undefined
				? {}
				: {
						dx: annotations.patternCell.dx,
						dy: annotations.patternCell.dy,
					}),
			...match(annotations.selector)
				.with(
					{
						type: "any",
					},
					() => ({
						selectorType: "any",
					}),
				)
				.with(
					{
						type: "group",
					},
					({ group }) => ({
						group,
					}),
				)
				.otherwise(() => ({})),
			...match(input)
				.with(
					{
						type: "counter",
					},
					({ cost }) => ({
						counterCost: cost,
					}),
				)
				.otherwise(() => ({})),
			...(annotations.counterRule === undefined
				? {}
				: {
						counterMin: annotations.counterRule.min,
						counterMax: annotations.counterRule.max,
						counterMinInclusive: annotations.counterRule.minInclusive,
						counterMaxInclusive: annotations.counterRule.maxInclusive,
					}),
			...match(annotations.outcome)
				.with(
					{
						type: "move",
					},
					({ target }) => ({
						selectorType: target?.type,
						group: target?.type === "group" ? target.group : undefined,
					}),
				)
				.with(
					{
						type: "item",
						subject: "item",
						target: P.nonNullable,
					},
					({ target }) => ({
						dropTarget: target.type,
						...(target.type !== "query"
							? {
									targetSpaceUid: target.spaceUid,
								}
							: {}),
						...(target.type === "position"
							? {
									x: target.x,
									y: target.y,
								}
							: {}),
					}),
				)
				.with(
					{
						type: "order",
					},
					(outcome) => ({
						productionUid: outcome.productionUid,
						orderTarget: outcome.target.type,
					}),
				)
				.with(
					{
						type: "counter",
					},
					(outcome) => ({
						counterDelta: outcome.delta,
					}),
				)
				.otherwise(() => ({})),
			...(annotations.pointUid === undefined
				? {}
				: {
						pointUid: annotations.pointUid,
					}),
			...(annotations.not === undefined
				? {}
				: {
						not: annotations.not,
					}),
			...(annotations.conditionField === undefined
				? {}
				: {
						conditionField: annotations.conditionField,
					}),
			...(annotations.outcomeConditionField === undefined
				? {}
				: {
						outcomeConditionField: annotations.outcomeConditionField,
					}),
			...(annotations.influenceIndex === undefined
				? {}
				: {
						influenceIndex: annotations.influenceIndex,
					}),
			...(input === undefined
				? {}
				: {
						inputType: input.type,
					}),
			...match({
				kind: edge.kind,
				input,
			})
				.with(
					{
						kind: "line-material",
						input: {
							type: "materials",
						},
					},
					({ input }) => ({
						mode: input.mode,
					}),
				)
				.otherwise(() => ({})),
			...(distance === undefined
				? {}
				: {
						distance,
					}),
			...quantityMetadata,
			...(annotations.outcomeForm === undefined
				? {}
				: {
						outcomeForm: annotations.outcomeForm,
					}),
			...(annotations.alternative === undefined
				? {}
				: {
						alternative: annotations.alternative,
					}),
			...(annotations.chance === undefined
				? {}
				: {
						chance: annotations.chance,
					}),
			...(annotations.inputIndex === undefined
				? {}
				: {
						inputIndex: annotations.inputIndex,
					}),
			...(annotations.role === undefined
				? {}
				: {
						role: annotations.role,
					}),
			...(annotations.boardLocal === undefined
				? {}
				: {
						boardLocal: annotations.boardLocal,
					}),
			...(annotations.position === undefined
				? {}
				: {
						x: annotations.position.x,
						y: annotations.position.y,
					}),
		},
	};
};

/** Compact summaries may name authored references beyond the returned edge slice. */
const readOperationReferenceNodeIdsFn = (operation: GraphDiscoveryOperation) => {
	const ids = [
		operation.owner,
	];
	const refs = match(operation)
		.returnType<
			| {
					readonly conditions: readonly (string | undefined)[];
					readonly selfItemUids?: readonly string[];
					readonly target?: string;
			  }
			| undefined
		>()
		.with(
			{
				kind: "line",
			},
			(line) => ({
				selfItemUids: line.selfItemUids,
				conditions: [
					line.availableConditionUid,
					line.interactionAvailableConditionUid,
					line.visibleConditionUid,
					line.reactionConditionUid,
				],
			}),
		)
		.with(
			{
				kind: "reaction",
			},
			(reaction) => ({
				selfItemUids: reaction.selfItemUids,
				conditions: [
					reaction.availableConditionUid,
					reaction.reactionConditionUid,
				],
			}),
		)
		.with(
			{
				kind: "interaction-branch",
			},
			(branch) => ({
				selfItemUids: branch.selfItemUids,
				conditions: [
					branch.availableConditionUid,
					branch.interactionAvailableConditionUid,
				],
			}),
		)
		.with(
			{
				kind: "interaction",
			},
			(interaction) => ({
				target: interaction.target,
				conditions: [
					interaction.availableConditionUid,
				],
			}),
		)
		.otherwise(() => undefined);
	if (refs === undefined) return ids;
	const logicOwner = operation.owner.startsWith("space:")
		? {
				ownerSpaceUid: operation.owner.slice("space:".length),
			}
		: {
				ownerItemUid: operation.owner.slice("item:".length),
			};
	if (refs.target !== undefined) ids.push(refs.target);
	for (const uid of refs.selfItemUids ?? []) ids.push(`item:${uid}`);
	for (const uid of refs.conditions)
		if (uid !== undefined)
			ids.push(
				readGraphLogicIdFn({
					kind: "condition",
					...logicOwner,
					uid,
				}),
			);
	return ids;
};

/** Projects selected graph facts without leaking authored documents or expanding operation outcomes. */
export const readGraphDiscoveryFn = (
	result: GraphResult,
	snapshotId: string,
	index: readGraphDiscoveryFn.Index,
	participants: readonly GraphOperationParticipant[] = [],
): GraphDiscoveryResult => {
	const operationIds = new Set(result.operations.map((operation) => operation.id));
	for (const edge of result.edges)
		if (edge.operationId !== undefined) operationIds.add(edge.operationId);
	const operations = [
		...operationIds,
	].flatMap((id) => {
		const operation = index.operations.get(id);
		return operation === undefined
			? []
			: [
					{
						...operation,
					},
				];
	});
	const matches: GraphDiscoveryMatch[] = participants
		.filter((participant) => operationIds.has(participant.operationId))
		.map(({ operationId, nodeId, role, edgeId }) => {
			const edge = edgeId === undefined ? undefined : index.edges.get(edgeId);
			return {
				operationId,
				nodeId,
				role,
				...(edge === undefined
					? {}
					: {
							edgeKind: edge.kind,
							metadata: readEdgeFn(edge).metadata,
						}),
			};
		});
	const nodeIds = new Set(result.nodes.map((node) => node.id));
	for (const participant of matches) nodeIds.add(participant.nodeId);
	for (const edge of result.edges) {
		nodeIds.add(edge.from);
		nodeIds.add(edge.to);
	}
	for (const operation of operations)
		for (const id of readOperationReferenceNodeIdsFn(operation)) nodeIds.add(id);
	return {
		projectId: result.projectId,
		revision: result.revision,
		snapshotId,
		status: result.status,
		truncated: result.truncated,
		reasons: result.reasons,
		expansions: result.expansions,
		paths: result.paths,
		nodes: [
			...nodeIds,
		]
			.sort()
			.flatMap((id) => {
				const node = index.nodes.get(id);
				return node === undefined
					? []
					: [
							node,
						];
			})
			.map(readGraphDiscoveryNodeFn),
		edges: result.edges.map(readEdgeFn),
		operations,
		...(matches.length === 0
			? {}
			: {
					matches,
				}),
	};
};

export namespace readGraphDiscoveryFn {
	/** Immutable snapshot indexes; projections return detached values, never these shared records. */
	export interface Index {
		readonly nodes: ReadonlyMap<string, GraphNode>;
		readonly edges: ReadonlyMap<string, GraphEdge>;
		readonly operations: ReadonlyMap<string, GraphDiscoveryOperation>;
	}
}
