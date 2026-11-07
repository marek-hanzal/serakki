import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readGraphOperationOutcomeFn } from "~/graph/fn/readGraphOperationOutcomeFn";
import { readGraphInfluenceIdFn } from "~/graph/fn/readGraphInfluenceIdFn";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { match, P } from "ts-pattern";
import type { GraphEdge } from "~/graph/type/GraphEdge";
import type { GraphNode } from "~/graph/type/GraphNode";
import type { GraphOperation } from "~/graph/type/GraphOperation";
import type { GraphFlowStep } from "~/graph/type/GraphFlowStep";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import type { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

const quantityFn = ({ min, max }: QuantitySchema.Type): string =>
	min === max ? `×${min}` : `×${min}–${max}`;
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
	const logicOwner = operation.owner.startsWith("space:")
		? {
				ownerSpaceUid: operation.owner.slice("space:".length),
			}
		: {
				ownerItemUid: operation.owner.slice("item:".length),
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
			({ data, execution, interactionAvailableConditionUid }) => [
				`Line ${textFn(data.title)}; uid=${data.uid}`,
				...(execution?.weight === undefined
					? []
					: [
							`Selection weight=${execution.weight}`,
						]),
				...match(execution)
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
									...logicOwner,
									uid: reaction.conditionUid,
								}),
							)}; pending until success or noop while true`,
						],
					)
					.with(
						{
							type: "interaction",
						},
						(use) => [
							`Interaction branch=${use.interactionBranch}; interactionUid=${use.sourceUid}; weight=${use.weight}; immediate atomic interaction`,
						],
					)
					.with(
						{
							ownerKind: "space",
							type: P.union("interval", "lifetime"),
						},
						(use) => [
							`Consumer=${use.type}; trigger=${use.trigger}; executionUid=${use.uid}`,
						],
					)
					.otherwise((execution) => [
						`Consumer=${execution.type}; executionUid=${execution.uid}; runtimeSeconds=${(execution.runtimeMs ?? 0) / 1000}; default=${execution.default}`,
					]),
				...(execution?.available === undefined
					? []
					: [
							`Available Condition: ${labelFn(
								nodes,
								readGraphLogicIdFn({
									kind: "condition",
									...logicOwner,
									uid: execution.available,
								}),
							)}`,
						]),
				...(interactionAvailableConditionUid === undefined
					? []
					: [
							`Interaction Available Condition: ${labelFn(
								nodes,
								readGraphLogicIdFn({
									kind: "condition",
									...logicOwner,
									uid: interactionAvailableConditionUid,
								}),
							)}`,
						]),
				...(execution === undefined
					? []
					: (execution.influences ?? []).map(
							(influence, index) =>
								`Influence ${index + 1}: ${labelFn(
									nodes,
									readGraphInfluenceIdFn({
										ownerItemUid: operation.owner.slice("item:".length),
										consumer: {
											type: "production",
											uid: execution.sourceUid,
										},
										uid: influence.uid,
									}),
								)}`,
						)),
				...data.input.map((input, index) =>
					match(input)
						.with(
							{
								type: "materials",
							},
							(input) =>
								`Input ${index + 1}: ${queryFn(input.query, nodes)}; ×${input.quantity}; consumed`,
						)
						.with(
							{
								type: "counter",
							},
							(input) => {
								const ownerItemUids = match(input.target)
									.with(
										{
											type: "self",
										},
										() =>
											operation.kind === "line"
												? operation.selfItemUids
												: undefined,
									)
									.with(
										{
											type: "query",
										},
										({ itemUid }) => [
											itemUid,
										],
									)
									.exhaustive();
								const counters =
									ownerItemUids === undefined
										? `Self local UID ${JSON.stringify(input.counterUid)} on the exact incoming Item`
										: ownerItemUids
												.map((ownerItemUid) =>
													labelFn(
														nodes,
														readGraphLogicIdFn({
															kind: "counter",
															ownerItemUid,
															uid: input.counterUid,
														}),
													),
												)
												.join(" | ");
								return `Input ${index + 1}: Counter ${counters}; cost=${input.cost}; one payer when the Line starts`;
							},
						)
						.exhaustive(),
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
				`Dragged Lines=${readInteractionLinesFn(data.dragged).length}; Target Lines=${readInteractionLinesFn(data.receiver).length}`,
			],
		)
		.with(
			{
				kind: "interaction-branch",
			},
			({ interaction, branch }) => [
				`${interaction.on === "apply" ? "Apply" : "Receive"} ${branch === "dragged" ? "Dragged" : "Target"} Outputs; interactionUid=${interaction.uid}; immediate atomic interaction`,
				...(interaction.available === undefined
					? []
					: [
							`Interaction Available Condition: ${labelFn(
								nodes,
								readGraphLogicIdFn({
									kind: "condition",
									...logicOwner,
									uid: interaction.available,
								}),
							)}`,
						]),
			],
		)
		.with(
			{
				kind: "reaction",
			},
			({ data }) => [
				`Reaction ${textFn(data.title)}; trigger Condition: ${labelFn(
					nodes,
					readGraphLogicIdFn({
						kind: "condition",
						...logicOwner,
						uid: data.conditionUid,
					}),
				)}`,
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
				kind: P.union("interval", "lifetime", "interaction-branch", "reaction"),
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
	const setConditionUid =
		root?.type === "roll-set" ? root.sets[setIndex ?? 0]?.available : undefined;
	if (root?.type === "roll-set")
		facts.push(
			`Output set ${(setIndex ?? 0) + 1}/${table.length}; relative weight=${root.sets[setIndex ?? 0]?.weight ?? 1}; weighted selection of one Condition-eligible set`,
		);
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
						`Order Production ${outcome.productionUid}: one queue intent; target=${outcome.target.type}; nearest accepting candidate`,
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
						type: "lock",
					},
					({ unlock }) =>
						unlock === undefined
							? "Outcome: permanently keep this pool's selected Line"
							: "Outcome: keep this pool's selected Line until its unlock Condition passes",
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
						`Output: ${labelFn(nodes, output.to)} ${quantityFn(value.quantity)}; placement=${value.placement}${value.target?.type === "position" ? `; target=${value.target.spaceUid} (${value.target.x}, ${value.target.y})` : ""}${value.destination === undefined ? "" : `; destination=${JSON.stringify(value.destination)}`}${value.quantity.min === value.quantity.max ? "" : "; quantity is randomly selected within the inclusive range"}`,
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
import { readInteractionLinesFn } from "~/item-apply-receive/fn/readInteractionLinesFn";
