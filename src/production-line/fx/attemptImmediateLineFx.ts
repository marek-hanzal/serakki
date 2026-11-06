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
import { LineSelectionUnlocksFx } from "~/production-line/context/LineSelectionUnlocksFx";
import { withLineSelectionUnlocksFx } from "~/production-line/fx/withLineSelectionUnlocksFx";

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

/** One pinned attempt commits payments and Outcomes together; a block publishes no candidate state. */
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
	const unlocks = yield* LineSelectionUnlocksFx;
	const rejectedFx = (type: "unavailable" | "block") =>
		unlocks.reapplyFx(runtime).pipe(
			Effect.map(
				(runtime): attemptImmediateLineFx.Result => ({
					type,
					runtime,
					facts: [],
				}),
			),
		);
	if (
		// biome-ignore lint/plugin/review-long-condition: A Space execution can run only while its instance, authored Space and generation still match.
		spaceExecution !== undefined &&
		(origin.space !== spaceExecution.space ||
			runtime.spaceExecutionByInstance?.[spaceExecution.space]?.generation !==
				spaceExecution.generation ||
			runtime.spaceUidByInstance[spaceExecution.space] !== definitions.uid)
	)
		return yield* rejectedFx("unavailable");
	if (spaceExecution !== undefined)
		yield* assertSpaceExecutionContextFx({
			definition: definitions,
			space: spaceExecution.space,
		});
	return yield* Effect.gen(function* () {
		const selected = yield* selectImmediateLineFx({
			definitions,
			subjectItemId,
			candidates,
			origin,
			runtime,
			randomSeed,
			conditionSubject: subject,
		});
		if (selected === undefined) return yield* rejectedFx("unavailable");
		const { line, executionUid, input } = selected;
		const resolved =
			line.outcome === undefined
				? undefined
				: yield* resolveOutcomeTableFx({
						definitions,
						ownerItemId: subjectItemId,
						subject,
						origin,
						contextRuntime: runtime,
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
			runtime,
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
		if (applied.type === "block") return yield* rejectedFx("block");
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
			read: Effect.succeed(runtime),
		}),
		Random.withSeed(randomSeed),
		Effect.catchTags({
			InputRunPlanInvalidError: () => rejectedFx("block"),
			JobOwnerBusyError: () => rejectedFx("block"),
		}),
	);
}, withLineSelectionUnlocksFx);
