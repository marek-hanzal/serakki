import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { readGraphSpaceDestinationIdFn } from "~/graph/fn/readGraphSpaceDestinationIdFn";
import { match } from "ts-pattern";
import type { GraphEdge } from "~/graph/type/GraphEdge";
import type { GraphNode } from "~/graph/type/GraphNode";
import type { GraphOperation } from "~/graph/type/GraphOperation";
import type { GraphFlowStep } from "~/graph/type/GraphFlowStep";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import type { MaterialQuantitySchema } from "~/production-input/schema/MaterialQuantitySchema";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import { OutcomeConditionFields } from "~/outcome/constant/OutcomeConditionFields";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

const quantityFn = ({ min, max }: MaterialQuantitySchema.Type): string =>
	min === max ? `×${min}` : `×${min}–${max ?? "∞"}`;
const textFn = (value: string): string => JSON.stringify(value).slice(1, -1);
const labelFn = (nodes: ReadonlyMap<string, GraphNode>, id: string): string => {
	const node = nodes.get(id);
	const identity = /^[\p{L}\p{N}_.:@/-]+$/u.test(id) ? id : JSON.stringify(id);
	return `${textFn(node?.title ?? id)} [${identity}]${node?.missing ? " (missing)" : ""}`;
};
const selectorFn = (selector: SelectorSchema.Type, nodes: ReadonlyMap<string, GraphNode>): string =>
	match(selector)
		.with(
			{
				type: "item",
			},
			({ itemUid }) => labelFn(nodes, `item:${itemUid}`),
		)
		.with(
			{
				type: "group",
			},
			({ group }) => `Group ${JSON.stringify(group)}`,
		)
		.exhaustive();
const queryFn = (query: ConditionQuerySchema.Type, nodes: ReadonlyMap<string, GraphNode>): string =>
	`${selectorFn(query.selector, nodes)}; distance=${query.distance}`;
/** Projects authored facts for one selected output occurrence, without evaluating availability. */
export const readGraphFlowEvidenceFn = (
	operation: GraphOperation,
	output: GraphEdge,
	fromRole: GraphFlowStep["evidence"]["fromRole"],
	participants: readonly string[],
	nodes: ReadonlyMap<string, GraphNode>,
	scheduler?: GraphOperation,
): GraphFlowStep["evidence"] => {
	const scheduling =
		operation.kind !== "line" ||
		operation.execution?.trigger === "manual" ||
		scheduler === undefined
			? undefined
			: match(scheduler)
					.with(
						{
							kind: "interval",
						},
						({ id, data }) => ({
							kind: "interval" as const,
							operationId: id,
							intervalSeconds: data.intervalMs / 1000,
						}),
					)
					.with(
						{
							kind: "lifetime",
						},
						({ id, data }) => ({
							kind: "lifetime" as const,
							operationId: id,
							durationSeconds: data.durationMs / 1000,
						}),
					)
					.otherwise(() => undefined);
	const facts = match(operation)
		.returnType<string[]>()
		.with(
			{
				kind: "line",
			},
			({ data, execution }) => [
				`Line ${textFn(data.title)}; uid=${data.uid}`,
				...(execution?.weight === undefined
					? []
					: [
							`Selection weight=${execution.weight}`,
						]),
				...match(execution)
					.with(undefined, () => [
						"Standalone definition; no execution binding",
					])
					.with(
						{
							type: "reaction",
						},
						(reaction) => [
							`Reaction ${textFn(reaction.reactionTitle)}; uid=${reaction.sourceUid}; executionUid=${reaction.uid}`,
							`Trigger Condition: ${labelFn(
								nodes,
								readGraphLogicIdFn({
									kind: "condition",
									ownerItemUid: operation.owner.slice("item:".length),
									uid: reaction.conditionUid,
								}),
							)}; pending until success or noop while true`,
						],
					)
					.otherwise((execution) => [
						`Consumer=${execution.type}; executionUid=${execution.uid}; runtimeSeconds=${execution.runtimeMs / 1000}; default=${execution.default}`,
					]),
				...LineConditionFields.map(
					(field) =>
						`${field} Condition: ${labelFn(
							nodes,
							readGraphLogicIdFn({
								kind: "condition",
								ownerItemUid: operation.owner.slice("item:".length),
								uid: data[field],
							}),
						)}`,
				),
				...(execution?.influences ?? []).map(
					(uid, index) =>
						`Influence ${index + 1}: ${labelFn(
							nodes,
							readGraphLogicIdFn({
								kind: "influence",
								ownerItemUid: operation.owner.slice("item:".length),
								uid,
							}),
						)}`,
				),
				...data.input.map((input, index) =>
					match(input)
						.with(
							{
								type: "materials",
							},
							(input) =>
								`Input ${index + 1}: ${queryFn(input.query, nodes)}; ${quantityFn(input.quantity)}; mode=${input.mode}`,
						)
						.with(
							{
								type: "counter",
							},
							(input) => {
								const ownerItemUid = match(input.target)
									.with(
										{
											type: "self",
										},
										() => operation.owner.slice("item:".length),
									)
									.with(
										{
											type: "query",
										},
										({ query }) => query.selector.itemUid,
									)
									.exhaustive();
								return `Input ${index + 1}: Counter ${labelFn(
									nodes,
									readGraphLogicIdFn({
										kind: "counter",
										ownerItemUid,
										uid: input.counterUid,
									}),
								)}; cost=${input.cost}; one payer when the Line starts`;
							},
						)
						.exhaustive(),
				),
			],
		)
		.with(
			{
				kind: "merge",
			},
			({ data }) => [
				`Merge action=${data.action}; effect=${data.effect}; ownership=${data.action === "space" ? "receiver" : "source"}`,
				data.action === "space"
					? `Transport destination: ${labelFn(nodes, readGraphSpaceDestinationIdFn(data.space))}; incoming item identity is unspecified`
					: `Target: ${selectorFn(data.target, nodes)}`,
				...(data.effect === "stack"
					? [
							`Fresh active form: ${labelFn(nodes, `item:${data.result}`)}; preserve exact receiver asleep`,
						]
					: []),
				...(data.effect === "restore"
					? [
							"Retire receiver and restore its immediate predecessor; remove receiver if none exists",
						]
					: []),
				...(data.effect === "replace"
					? [
							`Replacement: ${labelFn(nodes, `item:${data.result}`)}`,
						]
					: []),
			],
		)
		.with(
			{
				kind: "lifetime",
			},
			({ data }) => [
				`Lifetime timing; durationSeconds=${data.durationMs / 1000}`,
			],
		)
		.with(
			{
				kind: "interval",
			},
			({ data }) => [
				`Interval timing; intervalSeconds=${data.intervalMs / 1000}`,
			],
		)
		.exhaustive();
	const table =
		operation.kind === "line" || operation.kind === "merge"
			? operation.data.outcome
			: undefined;
	const { setIndex, rollIndex, outcomeIndex, outcome } = output.annotations;
	const set = setIndex === undefined ? undefined : table?.[setIndex];
	const roll = rollIndex === undefined ? undefined : set?.roll[rollIndex];
	if (set !== undefined && setIndex !== undefined) {
		facts.push(
			`Output set ${setIndex + 1}/${table?.length}; relative weight=${set.weight}; weighted selection of one Condition-eligible set`,
		);
		facts.push(
			...OutcomeConditionFields.map(
				(field) =>
					`Output set ${setIndex + 1} ${field} Condition: ${labelFn(
						nodes,
						readGraphLogicIdFn({
							kind: "condition",
							ownerItemUid: operation.owner.slice("item:".length),
							uid: set[field],
						}),
					)}`,
			),
		);
	}
	if (roll !== undefined && rollIndex !== undefined) {
		facts.push(
			`Roll ${rollIndex + 1}/${set?.roll.length}: ${roll.type}${roll.type === "chance" ? `; chance=${roll.chance}` : ""}; outcome ${outcomeIndex === undefined ? "?" : outcomeIndex + 1}/${roll.outcome.length}; every roll in the selected set is evaluated; outcomes share this roll and keep their own Condition gates`,
		);
	}
	if (outcome !== undefined) {
		facts.push(
			match(outcome)
				.with(
					{
						type: "time",
					},
					(value) => `Outcome: set world time to ${value.time}`,
				)
				.with(
					{
						type: "counter",
					},
					({ operation, amount }) =>
						`Outcome: ${operation} ${amount} ${operation === "add" ? "to" : "from"} ${labelFn(nodes, output.to)}; changes existing instances, no Item is produced`,
				)
				.with(
					{
						type: "stack",
					},
					() =>
						`Output: fresh active form ${labelFn(nodes, output.to)}; preserve exact owner asleep`,
				)
				.with(
					{
						type: "restore",
					},
					() =>
						"Outcome: retire exact owner and restore its runtime predecessor; no authored result definition",
				)
				.with(
					{
						type: "remove",
					},
					() => "Outcome: remove the exact owner; no Item is produced",
				)
				.with(
					{
						type: "playlist",
					},
					() => `Command: change background playlist to ${labelFn(nodes, output.to)}`,
				)
				.with(
					{
						type: "move",
					},
					(value) => `Outcome: move the existing item within ${value.distance} range`,
				)
				.with(
					{
						type: "item",
					},
					(value) =>
						`Output: ${labelFn(nodes, output.to)} ${quantityFn(value.quantity)}; placement=${value.placement}${value.spaceUid === undefined ? "" : `; space=${value.spaceUid}`}${value.quantity.min === value.quantity.max ? "" : "; quantity is randomly selected within the inclusive range"}`,
				)
				.with(
					{
						type: "space",
					},
					() => `Output: select space ${labelFn(nodes, output.to)}`,
				)
				.with(
					{
						type: "space-reset",
					},
					(value) =>
						`Output: apply space ${labelFn(nodes, output.to)} to ${value.targetSpaceUid === undefined ? "the operation origin space" : `space ${value.targetSpaceUid}`}`,
				)
				.exhaustive(),
		);
		facts.push(
			...OutcomeConditionFields.map(
				(field) =>
					`Selected outcome ${field} Condition: ${labelFn(
						nodes,
						readGraphLogicIdFn({
							kind: "condition",
							ownerItemUid: operation.owner.slice("item:".length),
							uid: outcome[field],
						}),
					)}`,
			),
		);
	}
	return {
		fromRole,
		output: match(output.kind)
			.with("merge-replacement", () => "replacement" as const)
			.with("merge-stack", () => "stack" as const)
			.otherwise(() => "outcome" as const),
		participants,
		...(scheduling === undefined
			? {}
			: {
					scheduling,
				}),
		facts,
	};
};
