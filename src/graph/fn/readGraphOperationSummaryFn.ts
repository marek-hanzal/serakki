import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { match } from "ts-pattern";
import type { GraphOperation } from "~/graph/type/GraphOperation";
import type { GraphDiscoveryOperation } from "~/graph/type/GraphDiscoveryOperation";

/** Bounded operation semantics shared by discovery and snapshot filter indexes. */
export const readGraphOperationSummaryFn = (
	operation: GraphOperation,
	ownerTitle: string,
): GraphDiscoveryOperation => {
	const outcomes = match(operation)
		.with(
			{
				kind: "line",
			},
			({ data }) => data.outcome,
		)
		.otherwise(() => undefined);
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
			({ data, execution, selfItemUids, interactionAvailableConditionUid }) => {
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
							type: "interaction",
						},
						({ sourceUid, interactionBranch }) => ({
							interactionUid: sourceUid,
							interactionBranch,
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
					interactionUid: executionSummary.interactionUid,
					interactionAvailableConditionUid,
					interactionBranch: executionSummary.interactionBranch,
					reactionTitle: executionSummary.reactionTitle,
					reactionConditionUid: executionSummary.reactionConditionUid,
					default: execution?.default,
					trigger: execution?.trigger,
					...(execution?.terminationCause === undefined
						? {}
						: {
								terminationCause: execution?.terminationCause,
							}),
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
				draggedLineCount: data.dragged?.length ?? 0,
				targetLineCount: data.receiver?.length ?? 0,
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
				kind: "lifetime",
			},
			({ data }) => ({
				...base,
				kind: "lifetime",
				title: `${ownerTitle} · Lifetime`,
				durationSeconds: data.durationMs / 1000,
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
				intervalSeconds: data.intervalMs / 1000,
			}),
		)
		.exhaustive();
};
