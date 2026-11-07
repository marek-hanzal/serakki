import { match } from "ts-pattern";
import type { GraphEdge } from "~/graph/type/GraphEdge";
import type { GraphFacts } from "~/graph/type/GraphFacts";
import type { GraphOperationIndex } from "~/graph/type/GraphOperationIndex";
import type { GraphIndexedOperation } from "~/graph/type/GraphIndexedOperation";
import type { GraphOperationParticipant } from "~/graph/type/GraphOperationParticipant";
import type { GraphOperationSource } from "~/graph/type/GraphOperationSource";

/** Indexes authored roles, including operations with no edges; guards never become outputs. */
const participantsFn = (facts: GraphFacts): readonly GraphOperationParticipant[] => {
	const participants = new Map<string, GraphOperationParticipant>();
	const addFn = (
		operationId: string,
		nodeId: string,
		role: GraphOperationParticipant["role"],
		edgeId?: string,
	) => {
		participants.set(
			JSON.stringify([
				operationId,
				nodeId,
				role,
				edgeId,
			]),
			{
				operationId,
				nodeId,
				role,
				...(edgeId === undefined
					? {}
					: {
							edgeId,
						}),
			},
		);
	};
	for (const operation of facts.operations) {
		addFn(operation.id, operation.owner, "owner");
		const on = match(operation)
			.with(
				{
					kind: "interaction",
				},
				({ data }) => data.on,
			)
			.with(
				{
					kind: "interaction-branch",
				},
				({ interaction }) => interaction.on,
			)
			.with(
				{
					kind: "line",
					execution: {
						type: "interaction",
					},
				},
				({ execution }) => execution.interactionOn,
			)
			.otherwise(() => undefined);
		if (on !== undefined)
			addFn(operation.id, operation.owner, on === "apply" ? "source" : "target");
	}
	for (const edge of facts.edges) {
		if (edge.operationId === undefined) continue;
		if (edge.kind === "interaction-selector") {
			addFn(
				edge.operationId,
				edge.annotations.role === "source" ? edge.from : edge.to,
				edge.annotations.role === "source" ? "source" : "target",
				edge.id,
			);
			continue;
		}
		const participant = match(edge.kind)
			.with("line-material", "counter-input", () => ({
				nodeId: edge.from,
				role: "input" as const,
			}))
			.with(
				"replace-outcome",
				"remove-outcome",
				"counter-outcome",
				"line-item-outcome",
				"interval-item-outcome",
				"interaction-item-outcome",
				"lifetime-item-outcome",
				"reaction-item-outcome",
				"move-outcome",
				"self-drop-outcome",
				"space-outcome",
				"space-reset-outcome",
				() => ({
					nodeId: edge.to,
					role: "output" as const,
				}),
			)
			.with(
				"rule-reference",
				"line-condition",
				"interaction-condition",
				"reaction-condition",
				"line-influence",
				"outcome-set-condition",
				"outcome-condition",
				"lock-unlock-condition",
				"playlist-outcome",
				"order-outcome",
				"drop-target",
				"move-target",
				"atmosphere-outcome",
				"space-reset-target",
				"item-space",
				() => ({
					nodeId: edge.to,
					role: "reference" as const,
				}),
			)
			.with(
				"inventory-space",
				"space-item",
				"space-atmosphere",
				"background-material",
				"item-material",
				"artwork-condition",
				"rule-space",
				"rule-atmosphere-point",
				"condition-ruleset",
				"influence-condition",
				"item-counter",
				"counter-influence",
				"rule-counter",
				"start-space",
				() => undefined,
			)
			.exhaustive();
		if (participant !== undefined)
			addFn(edge.operationId, participant.nodeId, participant.role, edge.id);
	}
	return [
		...participants.values(),
	];
};

/** Pure authored adjacency: every source and output belong to the same operation. */
export const compileGraphOperationIndexFn = (facts: GraphFacts): GraphOperationIndex => {
	const nodes = new Map(
		facts.nodes.map((node) => [
			node.id,
			node,
		]),
	);
	const participants = participantsFn(facts);
	const sourcesByOperation = new Map<string, Map<string, GraphOperationSource>>();
	for (const participant of participants) {
		if (participant.role === "output" || participant.role === "reference") continue;
		// A Counter cost spends state on one existing instance; it is not an acquisition source.
		if (participant.role === "input" && nodes.get(participant.nodeId)?.kind === "counter")
			continue;
		const sources =
			sourcesByOperation.get(participant.operationId) ??
			new Map<string, GraphOperationSource>();
		if (!sources.has(participant.nodeId))
			sources.set(participant.nodeId, {
				node: participant.nodeId,
				role: participant.role,
			});
		sourcesByOperation.set(participant.operationId, sources);
	}
	const outputsByOperation = new Map<string, GraphEdge[]>();
	for (const edge of facts.edges) {
		if (edge.operationId === undefined) continue;
		// Replacement aliases, references and receiver-to-space transport are structural relations.
		const output = match(edge.kind)
			.with(
				"replace-outcome",
				"line-item-outcome",
				"interval-item-outcome",
				"interaction-item-outcome",
				"lifetime-item-outcome",
				"reaction-item-outcome",
				"space-outcome",
				"space-reset-outcome",
				() => true,
			)
			.otherwise(() => false);
		if (!output) continue;
		const outputs = outputsByOperation.get(edge.operationId) ?? [];
		outputs.push(edge);
		outputsByOperation.set(edge.operationId, outputs);
	}
	const operations: GraphIndexedOperation[] = [];
	const outgoing = new Map<string, GraphIndexedOperation[]>();
	for (const operation of facts.operations) {
		const sources = [
			...(sourcesByOperation.get(operation.id)?.values() ?? []),
		];
		const indexed: GraphIndexedOperation = {
			operation,
			sources,
			outputs: outputsByOperation.get(operation.id) ?? [],
		};
		operations.push(indexed);
		if (indexed.outputs.length === 0) continue;
		for (const { node } of sources) {
			const entries = outgoing.get(node) ?? [];
			entries.push(indexed);
			outgoing.set(node, entries);
		}
	}
	return {
		nodes,
		participants,
		operations,
		outgoing,
	};
};
