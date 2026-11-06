import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { match } from "ts-pattern";
import type { GraphFacts } from "~/graph/type/GraphFacts";
import type { GraphOperationIndex } from "~/graph/type/GraphOperationIndex";
import type { GraphAuditFact } from "~/graph/type/GraphAuditFact";
import type { GraphAuditIndex } from "~/graph/type/GraphAuditIndex";

type OperationFactKind = Exclude<GraphAuditFact["kind"], "space">;

/** Presence-only facts share canonical operation roles and outputs with discovery and flow. */
export const compileGraphAuditFn = (
	facts: GraphFacts,
	operations: GraphOperationIndex,
): GraphAuditIndex => {
	const connected = new Set<string>();
	const nonReference = new Set<string>();
	const spaces = new Map<string, Set<string>>();
	const nonProducingCommands = new Set<string>();
	const evidence = new Map<string, Map<OperationFactKind, Set<string>>>();
	const addFn = (nodeId: string, kind: OperationFactKind, operationId: string) => {
		const categories = evidence.get(nodeId) ?? new Map<OperationFactKind, Set<string>>();
		const ids = categories.get(kind) ?? new Set<string>();
		ids.add(operationId);
		categories.set(kind, ids);
		evidence.set(nodeId, categories);
	};
	for (const edge of facts.edges) {
		if (
			edge.operationId !== undefined &&
			match(edge.kind)
				.with(
					"move-outcome",
					"self-drop-outcome",
					"playlist-outcome",
					"atmosphere-outcome",
					"remove-outcome",
					"counter-outcome",
					"order-outcome",
					"counter-input",
					() => true,
				)
				.otherwise(() => false)
		)
			nonProducingCommands.add(edge.operationId);
		connected.add(edge.from);
		connected.add(edge.to);
		if (
			match(edge.kind)
				.with(
					"rule-reference",
					"item-material",
					"artwork-condition",
					"drop-target",
					"move-target",
					"rule-space",
					"rule-atmosphere-point",
					"rule-counter",
					"counter-influence",
					"line-condition",
					"interaction-condition",
					"reaction-condition",
					"line-influence",
					"outcome-set-condition",
					"outcome-condition",
					"lock-unlock-condition",
					() => true,
				)
				.otherwise(() => false)
		) {
			if (edge.operationId !== undefined) {
				addFn(edge.from, "reference", edge.operationId);
				addFn(edge.to, "reference", edge.operationId);
			}
		} else {
			nonReference.add(edge.from);
			nonReference.add(edge.to);
		}
		if (edge.kind === "space-item") {
			const sources = spaces.get(edge.to) ?? new Set<string>();
			sources.add(edge.from);
			spaces.set(edge.to, sources);
		}
	}
	for (const participant of operations.participants) {
		if (
			participant.role === "input" ||
			participant.role === "target" ||
			participant.role === "source"
		)
			addFn(participant.nodeId, "usage", participant.operationId);
	}
	for (const { operation, outputs } of operations.operations) {
		for (const output of outputs) addFn(output.to, "producer", operation.id);
		if (operation.kind === "interaction") addFn(operation.owner, "usage", operation.id);
		const behavior = match(operation)
			.with(
				{
					kind: "interaction",
				},
				() => true,
			)
			.with(
				{
					kind: "line",
				},
				({ data }) =>
					data.input.length > 0 ||
					// A command remains authored behavior when its incoming Self has no static edge.
					readOutcomeSetsFn(data.outcome).some((set) =>
						readOutcomeRollsFn(set).some(({ outcome }) => outcome.length > 0),
					) === true,
			)
			.with(
				{
					kind: "lifetime",
				},
				({ data }) => data.type === "sequence",
			)
			.with(
				{
					kind: "interval",
				},
				() => outputs.length > 0 || nonProducingCommands.has(operation.id),
			)
			.exhaustive();
		addFn(operation.owner, behavior ? "behavior" : "configuration-only", operation.id);
	}
	return {
		items: facts.nodes
			.filter((node) => node.kind === "item" && !node.missing)
			.map((node) => {
				const categories = evidence.get(node.id);
				const itemFacts: GraphAuditFact[] = (
					[
						"producer",
						"usage",
						"behavior",
						"configuration-only",
						"reference",
					] as const
				).map((kind) => {
					const ids = categories?.get(kind);
					return {
						kind,
						count: ids?.size ?? 0,
						operationIds: [
							...(ids ?? []),
						]
							.sort()
							.slice(0, 3),
					};
				});
				const sources = spaces.get(node.id);
				itemFacts.push({
					kind: "space",
					count: sources?.size ?? 0,
					nodeIds: [
						...(sources ?? []),
					]
						.sort()
						.slice(0, 3),
				});
				return {
					nodeId: node.id,
					connected: connected.has(node.id),
					referenceOnly:
						connected.has(node.id) &&
						!nonReference.has(node.id) &&
						!categories?.has("behavior"),
					facts: itemFacts,
				};
			})
			.sort((a, b) => a.nodeId.localeCompare(b.nodeId)),
	};
};
