import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { match } from "ts-pattern";
import type { GraphOperation } from "~/graph/type/GraphOperation";
import type { GraphDiscoveryOperation } from "~/graph/type/GraphDiscoveryOperation";
import { readGraphOperationOutcomeFn } from "./readGraphOperationOutcomeFn";

/** Bounded operation semantics shared by discovery and snapshot filter indexes. */
export const readGraphOperationSummaryFn = (
	operation: GraphOperation,
	ownerTitle: string,
): GraphDiscoveryOperation => {
	const outcomes = readGraphOperationOutcomeFn(operation);
	const base = {
		id: operation.id,
		owner: operation.owner,
		hasOutcomes: readOutcomeSetsFn(outcomes).some((set) =>
			readOutcomeRollsFn(set).some((roll) => roll.outcome.length > 0),
		),
	};
	return match(operation)
		.returnType<GraphDiscoveryOperation>()
		.with(
			{
				kind: "line",
			},
			({ data, execution, selfItemUids }) => {
				const executionSummary = match(execution)
					.returnType<
						Partial<
							Extract<
								GraphDiscoveryOperation,
								{
									kind: "line";
								}
							>
						>
					>()
					.with(
						{
							type: "production",
						},
						({ artwork }) => ({
							artworkUid: artwork,
						}),
					)
					.with(
						{
							type: "reaction",
						},
						({ reactionTitle, conditionUid }) => ({
							reactionTitle,
							reactionConditionUid: conditionUid,
						}),
					)
					.otherwise(() => ({}));
				return {
					...base,
					kind: "line",
					title: data.title,
					lineUid: data.uid,
					outcomeForm: data.outcome?.type,
					selfItemUids,
					artworkUid: executionSummary.artworkUid,
					runtimeSeconds:
						execution?.runtimeMs === undefined ? undefined : execution.runtimeMs / 1000,
					executionUid: execution?.uid,
					consumer: execution?.type,
					reactionTitle: executionSummary.reactionTitle,
					reactionConditionUid: executionSummary.reactionConditionUid,
					intervalUid: execution?.type === "interval" ? execution.sourceUid : undefined,
					default: execution?.default,
					trigger: execution?.trigger,
					weight: execution?.weight,
					visibleConditionUid: execution?.visible,
					availableConditionUid: execution?.available,
				};
			},
		)
		.with(
			{
				kind: "interaction",
			},
			({ data }) => ({
				...base,
				kind: "interaction",
				title: `${ownerTitle} · ${data.on === "apply" ? "Apply" : "Receive"}`,
				on: data.on,
				availableConditionUid: data.available,
				draggedOutcomeCount:
					data.dragged === undefined
						? undefined
						: readOutcomeSetsFn(data.dragged).flatMap((set) =>
								readOutcomeRollsFn(set).flatMap(({ outcome }) => outcome),
							).length,
				targetOutcomeCount:
					data.receiver === undefined
						? undefined
						: readOutcomeSetsFn(data.receiver).flatMap((set) =>
								readOutcomeRollsFn(set).flatMap(({ outcome }) => outcome),
							).length,
				ownership: data.on === "receive" ? "receiver" : "source",
				selectorType: data.selector.type,
				...match(data.selector)
					.with(
						{
							type: "item",
						},
						({ itemUid }) => ({
							target: `item:${itemUid}`,
						}),
					)
					.with(
						{
							type: "group",
						},
						({ group }) => ({
							targetGroup: group,
						}),
					)
					.with(
						{
							type: "any",
						},
						() => ({}),
					)
					.exhaustive(),
			}),
		)
		.with(
			{
				kind: "interaction-branch",
			},
			({ data, interaction, branch, selfItemUids }) => ({
				...base,
				kind: "interaction-branch",
				title: `${ownerTitle} · ${interaction.on === "apply" ? "Apply" : "Receive"} · ${branch === "dragged" ? "Dragged" : "Target"} Outputs`,
				on: interaction.on,
				outcomeForm: data.type,
				interactionUid: interaction.uid,
				interactionBranch: branch === "dragged" ? "dragged" : "target",
				availableConditionUid: data.available,
				interactionAvailableConditionUid: interaction.available,
				selfItemUids,
			}),
		)
		.with(
			{
				kind: "reaction",
			},
			({ data, owner }) => ({
				...base,
				kind: "reaction",
				title: data.title,
				outcomeForm: "sequence",
				reactionUid: data.uid,
				reactionConditionUid: data.conditionUid,
				availableConditionUid: data.available,
				selfItemUids: owner.startsWith("item:")
					? [
							owner.slice("item:".length),
						]
					: [],
			}),
		)
		.with(
			{
				kind: "interval",
			},
			({ data }) => ({
				...base,
				kind: "interval",
				title: `${ownerTitle} · Interval`,
				intervalUid: data.uid,
				intervalSeconds: data.intervalMs / 1000,
				outcomeForm: data.type,
				availableConditionUid: data.type === undefined ? undefined : data.available,
			}),
		)
		.exhaustive();
};
