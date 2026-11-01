import { readGraphSpaceDestinationIdFn } from "~/graph/fn/readGraphSpaceDestinationIdFn";
import { match, P } from "ts-pattern";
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
				kind: P.union("line", "merge"),
			},
			({ data }) => data.outcome,
		)
		.otherwise(() => undefined);
	const base = {
		id: operation.id,
		owner: operation.owner,
		hasOutcomes:
			outcomes?.some((set) => set.roll.some((roll) => roll.outcome.length > 0)) ?? false,
	};
	return match(operation)
		.returnType<GraphDiscoveryOperation>()
		.with(
			{
				kind: "line",
			},
			({ data, execution }) => ({
				...base,
				kind: "line",
				title: data.title,
				lineUid: data.uid,
				artworkUid: execution?.type === "production" ? execution.artwork : undefined,
				runtimeSeconds:
					execution?.runtimeMs === undefined ? undefined : execution.runtimeMs / 1000,
				executionUid: execution?.uid,
				consumer: execution?.type,
				reactionTitle: execution?.type === "reaction" ? execution.reactionTitle : undefined,
				reactionConditionUid:
					execution?.type === "reaction" ? execution.conditionUid : undefined,
				default: execution?.default,
				trigger: execution?.trigger,
				...(execution?.terminationCause === undefined
					? {}
					: {
							terminationCause: execution?.terminationCause,
						}),
				weight: execution?.weight,
				showConditionUid: execution?.show,
				hideConditionUid: execution?.hide,
				enableConditionUid: data.enable,
				disableConditionUid: data.disable,
			}),
		)
		.with(
			{
				kind: "merge",
			},
			({ data }) => ({
				...base,
				kind: "merge",
				title: `${ownerTitle} · Merge`,
				action: data.action,
				effect: data.effect,
				ownership: match(data)
					.returnType<"source" | "receiver">()
					.with(
						{
							action: "space",
						},
						() => "receiver",
					)
					.otherwise(() => "source"),
				...match(data)
					.with(
						{
							action: "space",
						},
						({ space }) => ({
							destination: readGraphSpaceDestinationIdFn(space),
						}),
					)
					.otherwise(({ target }) =>
						match(target)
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
							.exhaustive(),
					),
				...match(data)
					.with(
						{
							effect: "stack",
						},
						({ result }) => ({
							stackForm: `item:${result}`,
						}),
					)
					.with(
						{
							effect: "replace",
						},
						({ result }) => ({
							replacement: `item:${result}`,
						}),
					)
					.otherwise(() => ({})),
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
