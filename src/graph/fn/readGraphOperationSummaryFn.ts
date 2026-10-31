import { readGraphSpaceDestinationIdFn } from "~/graph/fn/readGraphSpaceDestinationIdFn";
import { match } from "ts-pattern";
import type { GraphOperation } from "~/graph/type/GraphOperation";
import type { GraphDiscoveryOperation } from "~/graph/type/GraphDiscoveryOperation";

/** Bounded operation semantics shared by discovery and snapshot filter indexes. */
export const readGraphOperationSummaryFn = (
	operation: GraphOperation,
	ownerTitle: string,
): GraphDiscoveryOperation => {
	const outcomes =
		operation.kind === "line" || operation.kind === "merge"
			? operation.data.outcome
			: undefined;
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
				runtimeSeconds: execution === undefined ? undefined : execution.runtimeMs / 1000,
				executionUid: execution?.uid,
				consumer: execution?.type,
				default: execution?.default,
				trigger: execution?.trigger,
				...(execution?.terminationCause === undefined
					? {}
					: {
							terminationCause: execution?.terminationCause,
						}),
				weight: data.weight,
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
				ownership: data.action === "space" ? "receiver" : "source",
				...(data.action === "space"
					? {
							destination: readGraphSpaceDestinationIdFn(data.space),
						}
					: {
							target: `item:${data.target.itemUid}`,
						}),
				...(data.effect === "stack"
					? {
							stackForm: `item:${data.result}`,
						}
					: {}),
				...(data.effect === "replace"
					? {
							replacement: `item:${data.result}`,
						}
					: {}),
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
		.with(
			{
				kind: "depletion",
			},
			({ data }) => ({
				...base,
				kind: "depletion",
				title: `${ownerTitle} · Depletion`,
				amount: data.amount,
			}),
		)
		.exhaustive();
};
