import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";

import { Effect, Random } from "effect";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import type { SpaceExecutionIdentity } from "~/space/type/SpaceExecutionIdentity";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { readSpaceLineEntriesFn } from "~/space/fn/readSpaceLineEntriesFn";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import { selectImmediateLineFx } from "./selectImmediateLineFx";
import { applyImmediateLineInputsFx } from "~/production-input/fx/applyImmediateLineInputsFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { assertSpaceExecutionContextFx } from "~/space/fx/assertSpaceExecutionContextFx";
import { prepareLineSelectionFx } from "~/production-line/fx/prepareLineSelectionFx";

export namespace attemptImmediateLineFx {
	export interface Candidate {
		readonly line: LineSchema.Type;
		readonly available?: string;
		readonly weight: number;
		readonly executionUid: string;
	}
	export type Props = {
		readonly candidates: readonly Candidate[];
		readonly origin: BoardLocationSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly randomSeed: string;
		readonly selectionPool?: LineSelectionPool;
	} & (
		| {
				readonly definitions: ConditionDefinitions;
				readonly subjectItemId: string;
				readonly subject?: RuntimeItemSchema.Type;
				readonly spaceExecution?: never;
		  }
		| {
				readonly definitions: ConditionDefinitions & readSpaceLineEntriesFn.Owner;
				readonly subjectItemId?: never;
				readonly subject?: never;
				readonly spaceExecution: SpaceExecutionIdentity;
		  }
	);
	export interface Result extends RuntimeFactResult {
		readonly type: "success" | "noop" | "unavailable" | "block";
	}
}

/** Pool preparation belongs inside the attempt so a rejection restores the pre-unlock snapshot. */
export const attemptImmediateLineFx = Effect.fnUntraced(function* ({
	definitions,
	subjectItemId,
	subject,
	spaceExecution,
	candidates,
	origin,
	runtime,
	randomSeed,
	selectionPool,
}: attemptImmediateLineFx.Props) {
	const rejectedFn = (type: "unavailable" | "block"): attemptImmediateLineFx.Result => ({
		type,
		runtime,
		facts: [],
	});
	if (
		// biome-ignore lint/plugin/review-long-condition: A Space execution can run only while its instance, authored Space and generation still match.
		spaceExecution !== undefined &&
		(origin.space !== spaceExecution.space ||
			runtime.spaceExecutionByInstance?.[spaceExecution.space]?.generation !==
				spaceExecution.generation ||
			runtime.spaceUidByInstance[spaceExecution.space] !== definitions.uid)
	)
		return rejectedFn("unavailable");
	if (spaceExecution !== undefined)
		yield* assertSpaceExecutionContextFx({
			definition: definitions,
			space: spaceExecution.space,
		});
	const prepared =
		selectionPool === undefined
			? {
					runtime,
					candidates,
				}
			: yield* prepareLineSelectionFx({
					pool: selectionPool,
					definitions,
					candidates,
					readLineUidFn: ({ line }) => line.uid,
					origin,
					runtime,
					subjectItemId,
					subject,
				});
	const attemptRuntime = prepared.runtime;
	return yield* Effect.gen(function* () {
		const selected = yield* selectImmediateLineFx({
			definitions,
			subjectItemId,
			candidates: prepared.candidates,
			origin,
			runtime: attemptRuntime,
			randomSeed,
			conditionSubject: subject,
		});
		if (selected === undefined) return rejectedFn("unavailable");
		const { line, executionUid, input } = selected;
		const resolved =
			line.outcome === undefined
				? undefined
				: yield* resolveOutcomeTableFx({
						definitions,
						ownerItemId: subjectItemId,
						subject,
						origin,
						contextRuntime: attemptRuntime,
						outcome: line.outcome,
						spaceExecution,
						selection:
							selectionPool === undefined
								? undefined
								: {
										pool: selectionPool,
										lineUid: line.uid,
									},
					});
		const paid = yield* applyImmediateLineInputsFx({
			lines: [
				{
					input,
					ownerItemId: subjectItemId,
					executionUid,
				},
			],
			runtime: attemptRuntime,
		});
		if (resolved === undefined)
			return {
				type: paid.runtime === runtime ? "noop" : "success",
				...paid,
			} satisfies attemptImmediateLineFx.Result;
		const applied = yield* applyOutcomeTableFx({
			outcome: resolved,
			runtime: paid.runtime,
		});
		if (applied.type === "block") return rejectedFn("block");
		return {
			type: applied.runtime === runtime ? "noop" : "success",
			runtime: applied.runtime,
			facts: [
				...paid.facts,
				...(applied.effects.length === 0
					? []
					: [
							{
								type: "outcome:applied" as const,
								originItemId: subjectItemId,
								originSpace: spaceExecution,
								effects: applied.effects,
							},
						]),
			],
		} satisfies attemptImmediateLineFx.Result;
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(attemptRuntime),
		}),
		Random.withSeed(randomSeed),
		Effect.catchTags({
			InputRunPlanInvalidError: () => Effect.succeed(rejectedFn("block")),
			JobOwnerBusyError: () => Effect.succeed(rejectedFn("block")),
		}),
	);
});
