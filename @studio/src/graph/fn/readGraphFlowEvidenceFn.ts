import type { z } from "zod";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readGraphOperationOutcomeFn } from "~studio/graph/fn/readGraphOperationOutcomeFn";
import { readGraphLogicIdFn } from "~studio/graph/fn/readGraphLogicIdFn";
import { isMatching, match, P } from "ts-pattern";
import type { GraphEdge } from "~studio/graph/type/GraphEdge";
import type { GraphNode } from "~studio/graph/type/GraphNode";
import type { GraphOperation } from "~studio/graph/type/GraphOperation";
import type { GraphFlowStep } from "~studio/graph/type/GraphFlowStep";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import type { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

const quantityFn = ({ min, max }: z.infer<typeof QuantitySchema>): string =>
	min === max ? `×${min}` : `×${min}–${max}`;
const textFn = (value: string | number): string =>
	typeof value === "number" ? String(value) : JSON.stringify(value).slice(1, -1);
const labelFn = (nodes: ReadonlyMap<string, GraphNode>, id: string): string => {
	const node = nodes.get(id);
	const identity = /^[\p{L}\p{N}_.:@/-]+$/u.test(id) ? id : JSON.stringify(id);
	return `${textFn(node?.title ?? id)} [${identity}]${node?.missing ? " (missing)" : ""}`;
};
const selectorFn = (selector: SelectorSchema.Type, nodes: ReadonlyMap<string, GraphNode>): string =>
	match(selector)
		.with(
			{
				type: "any",
			},
			() => "Any",
		)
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
			({ groupUid }) => `Group ${JSON.stringify(groupUid)}`,
		)
		.exhaustive();
const queryFn = (
	query: z.infer<typeof ConditionQuerySchema>,
	nodes: ReadonlyMap<string, GraphNode>,
): string => `${selectorFn(query.selector, nodes)}; distance=${query.distance}`;
/** Projects authored facts for one selected output occurrence, without evaluating availability. */
export const readGraphFlowEvidenceFn = (
	operation: GraphOperation,
	output: GraphEdge,
	fromRole: GraphFlowStep["evidence"]["fromRole"],
	participants: readonly string[],
	nodes: ReadonlyMap<string, GraphNode>,
	scheduler?: GraphOperation,
): GraphFlowStep["evidence"] => {
	const logicOwner = {
		ownerItemUid: Number(operation.owner.slice("item:".length)),
	};
	const scheduling =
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
							intervalUid: data.uid,
							intervalSeconds: data.intervalMs / 1000,
						}),
					)
					.otherwise(() => undefined);
	const facts = match(operation)
		.returnType<string[]>()
		.with(
			{
				kind: "line",
			},
			({ data }) => [
				`Line ${textFn(data.title)}; uid=${data.uid}`,
				`Production; uid=${data.uid}; runtimeSeconds=${data.runtimeMs / 1000}`,
				...(data.available === undefined
					? []
					: [
							`Available Condition (start only): ${labelFn(
								nodes,
								readGraphLogicIdFn({
									kind: "condition",
									...logicOwner,
									uid: data.available,
								}),
							)}`,
						]),
				...(data.runWhile === undefined
					? []
					: [
							`Run while Condition (start and continuation): ${labelFn(
								nodes,
								readGraphLogicIdFn({
									kind: "condition",
									...logicOwner,
									uid: data.runWhile,
								}),
							)}`,
						]),
				...data.input.map(
					(input, index) =>
						`Input ${index + 1}: ${queryFn(input.query, nodes)}; ×${input.quantity}; consumed`,
				),
			],
		)
		.with(
			{
				kind: "interaction",
			},
			({ data }) => [
				`${data.on === "apply" ? "Apply" : "Receive"}; owner branch runs first; two exact Self branches settle atomically`,
				`${data.on === "apply" ? "Target" : "Incoming"}: ${selectorFn(data.selector, nodes)}`,
			],
		)
		.with(
			{
				kind: "interaction-branch",
			},
			({ interaction, branch }) => [
				`${interaction.on === "apply" ? "Apply" : "Receive"} ${branch === "dragged" ? "Dragged" : "Target"} Outputs; interactionUid=${interaction.uid}; immediate atomic interaction`,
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
	const root = readGraphOperationOutcomeFn(operation);
	const table = readOutcomeSetsFn(root);
	if (root !== undefined)
		facts.push(
			`Outcome form=${root.type}; ${match(root.type)
				.with("sequence", () => "direct ordered outcomes")
				.with("roll", () => "ordered rolls without sets")
				.with("roll-set", () => "weighted alternative sets")
				.exhaustive()}`,
		);
	const { setIndex, rollIndex, outcomeIndex, outcome } = output.annotations;
	const set = table[setIndex ?? 0];
	const planConditionUid = match(operation)
		.with(
			{
				kind: P.union("interval", "interaction-branch"),
				data: {
					type: P.union("sequence", "roll", "roll-set"),
				},
			},
			({ data }) => data.available,
		)
		.otherwise(() => undefined);
	if (planConditionUid !== undefined)
		facts.push(
			`Outcome plan available Condition: ${labelFn(
				nodes,
				readGraphLogicIdFn({
					kind: "condition",
					...logicOwner,
					uid: planConditionUid,
				}),
			)}`,
		);
	const setConditionUid = match(root)
		.with(
			{
				type: "roll-set",
			},
			(root) => {
				const available = root.sets[setIndex ?? 0]?.available;
				facts.push(
					`Output set ${(setIndex ?? 0) + 1}/${table.length}; relative weight=${root.sets[setIndex ?? 0]?.weight ?? 1}; weighted selection of one Condition-eligible set`,
				);
				return available;
			},
		)
		.otherwise(() => undefined);
	if (setConditionUid !== undefined) {
		facts.push(
			`Output set ${(setIndex ?? 0) + 1} available Condition: ${labelFn(
				nodes,
				readGraphLogicIdFn({
					kind: "condition",
					...logicOwner,
					uid: setConditionUid,
				}),
			)}`,
		);
	}
	match(set)
		.with(
			{
				type: "sequence",
			},
			({ outcome }) =>
				facts.push(
					`Direct sequence: outcome ${outcomeIndex === undefined ? "?" : outcomeIndex + 1}/${outcome.length}; outcomes run in authored order with their own Condition gates`,
				),
		)
		.with(
			{
				type: "roll",
			},
			({ roll }) => {
				const selected = rollIndex === undefined ? undefined : roll[rollIndex];
				if (selected === undefined || rollIndex === undefined) return;
				facts.push(
					`Roll ${rollIndex + 1}/${roll.length}: chance=${selected.chance}; outcome ${outcomeIndex === undefined ? "?" : outcomeIndex + 1}/${selected.outcome.length}; every roll in the selected set is evaluated; outcomes share this roll and keep their own Condition gates`,
				);
			},
		)
		.otherwise(() => undefined);
	if (outcome !== undefined) {
		facts.push(
			match(outcome)
				.with(
					{
						type: "order",
					},
					(outcome) =>
						`Order Production ${outcome.productionUid}: immediate paid start; target=${outcome.target.type}; nearest ready candidate`,
				)

				.with(
					{
						type: "item",
						subject: "self",
					},
					(value) =>
						`Outcome: Drop Self; placement=${value.placement}; preserves exact identity and state`,
				)
				.with(
					{
						type: "replace",
					},
					() =>
						"Outcome: Retire Self and spawn a fresh identity in its exact cell; ordinary removal cleanup",
				)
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
					({ delta }) =>
						`Outcome: change ${labelFn(nodes, output.to)} by ${delta > 0 ? "+" : ""}${delta}; changes existing instances, no Item is produced`,
				)
				.with(
					{
						type: "counter-transfer",
					},
					() =>
						`Outcome: transfer ${labelFn(nodes, output.to)} with its live bounds to the exact Replace successor`,
				)
				.with(
					{
						type: "remove",
					},
					() => "Outcome: remove exact Self; no Item is produced",
				)
				.with(
					{
						type: "atmosphere",
					},
					() =>
						`Command: select Atmosphere ${labelFn(nodes, output.to)} for the captured origin instance`,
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
					(value) =>
						`Outcome: at most one neighboring step/contact; ${value.target === undefined ? "Wander" : "nearest reachable target"}`,
				)
				.with(
					{
						type: "item",
						subject: "item",
					},
					(value) =>
						`Output: ${labelFn(nodes, output.to)} ${quantityFn(value.quantity)}; placement=${value.placement}${
							isMatching(
								{
									type: "position",
								},
								value.target,
							)
								? `; target=${value.target.spaceUid} (${value.target.x}, ${value.target.y})`
								: ""
						}${value.destination === undefined ? "" : `; destination=${JSON.stringify(value.destination)}`}${value.quantity.min === value.quantity.max ? "" : "; quantity is randomly selected within the inclusive range"}`,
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
		if (outcome.available !== undefined)
			facts.push(
				`Selected outcome available Condition: ${labelFn(
					nodes,
					readGraphLogicIdFn({
						kind: "condition",
						...logicOwner,
						uid: outcome.available,
					}),
				)}`,
			);
	}
	return {
		fromRole,
		output: match(output.kind)
			.with("replace-outcome", () => "replacement" as const)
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
