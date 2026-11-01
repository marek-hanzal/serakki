import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { resolveCounterOutcomeFx } from "./resolveCounterOutcomeFx";
import type { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { Effect } from "effect";
import { match } from "ts-pattern";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { ResolvedOutcomeRoll } from "~/outcome/type/ResolvedOutcomeRoll";
import { selectRollSetFx } from "./selectRollSetFx";
import { rollFx } from "./rollFx";
import { resolveItemOutcomeFx } from "./resolveItemOutcomeFx";
import { resolveSpaceOutcomeFx } from "./resolveSpaceOutcomeFx";

export namespace resolveOutcomeTableFx {
	export interface Props {
		readonly definitions: evaluateConditionFx.Props["definitions"];
		readonly ownerItemId: IdSchema.Type;
		readonly lineUid?: IdSchema.Type;
		readonly mergeActionId?: string;
		readonly origin: BoardLocationSchema.Type;
		readonly contextRuntime?: RuntimeSchema.Type;
		readonly outcome: OutcomeTableSchema.Type;
	}
	export interface Result {
		readonly roll: readonly ResolvedOutcomeRoll[];
	}
}

/** Resolves each complete roll against the caller's pinned snapshot without applying it. */
export const resolveOutcomeTableFx = Effect.fn("resolveOutcomeTableFx")(function* ({
	definitions,
	origin,
	contextRuntime,
	outcome,
	ownerItemId,
	lineUid,
	mergeActionId,
}: resolveOutcomeTableFx.Props) {
	const runtime = yield* readRuntimeFx();
	return yield* Effect.gen(function* () {
		const selected = yield* selectRollSetFx({
			definitions,
			set: outcome,
			subjectItemId: ownerItemId,
			origin,
			contextRuntime,
		});
		if (selected === undefined)
			return {
				roll: [],
			} satisfies resolveOutcomeTableFx.Result;
		const rolls: ResolvedOutcomeRoll[] = [];
		for (const roll of selected.roll) {
			const selectedOutcomes = yield* rollFx({
				roll,
			});
			const results = yield* Effect.forEach(
				selectedOutcomes,
				(
					entry,
				): Effect.Effect<
					ResolvedOutcome | undefined,
					evaluateConditionFx.Error | CounterEvaluationError,
					RuntimeFx | GameConfigFx
				> =>
					match(entry)
						.with(
							{
								type: "counter",
							},
							(outcome) =>
								resolveCounterOutcomeFx({
									outcome,
									definitions,
									origin,
									contextRuntime,
									subjectItemId: ownerItemId,
								}),
						)
						.with(
							{
								type: "stack",
							},
							{
								type: "restore",
							},
							{
								type: "remove",
							},
							(outcome) =>
								Effect.gen(function* () {
									if (
										!(yield* evaluateConditionGateFx({
											definitions,
											origin,
											allow: outcome.enable,
											veto: outcome.disable,
											runtime,
											subjectItemId: ownerItemId,

											contextRuntime,
										})).active
									)
										return undefined;
									return match(outcome)
										.with(
											{
												type: "stack",
											},
											(outcome) =>
												({
													type: "stack",
													ownerItemId,
													itemUid: outcome.itemUid,
													lineUid,
													mergeActionId,
												}) satisfies ResolvedOutcome.Stack,
										)
										.with(
											{
												type: "restore",
											},
											{
												type: "remove",
											},
											(outcome) =>
												({
													type: outcome.type,
													ownerItemId,
												}) satisfies
													| ResolvedOutcome.Restore
													| ResolvedOutcome.Remove,
										)
										.exhaustive();
								}),
						)
						.with(
							{
								type: "move",
							},
							(outcome) =>
								Effect.gen(function* () {
									if (
										!(yield* evaluateConditionGateFx({
											definitions,
											origin,
											allow: outcome.enable,
											veto: outcome.disable,
											runtime,
											subjectItemId: ownerItemId,

											contextRuntime,
										})).active
									)
										return undefined;
									return {
										type: "move",
										ownerItemId,
										distance: outcome.distance,
									} satisfies ResolvedOutcome.Move;
								}),
						)
						.with(
							{
								type: "item",
							},
							(outcome) =>
								resolveItemOutcomeFx({
									definitions,
									subjectItemId: ownerItemId,
									outcome,
									origin,

									contextRuntime,
								}),
						)
						.with(
							{
								type: "space",
							},
							(outcome) =>
								resolveSpaceOutcomeFx({
									definitions,
									ownerItemId,
									outcome,
									origin,

									contextRuntime,
								}),
						)
						.with(
							{
								type: "playlist",
							},
							{
								type: "time",
							},
							(outcome) =>
								Effect.gen(function* () {
									if (
										!(yield* evaluateConditionGateFx({
											definitions,
											origin,
											allow: outcome.enable,
											veto: outcome.disable,
											runtime,
											subjectItemId: ownerItemId,

											contextRuntime,
										})).active
									)
										return undefined;
									return match(outcome)
										.with(
											{
												type: "time",
											},
											({ time }) =>
												({
													type: "time",
													time,
												}) satisfies ResolvedOutcome.Time,
										)
										.with(
											{
												type: "playlist",
											},
											({ playlistUid }) =>
												({
													type: "playlist",
													...(playlistUid === undefined
														? {}
														: {
																playlistUid,
															}),
												}) satisfies ResolvedOutcome.Playlist,
										)
										.exhaustive();
								}),
						)
						.with(
							{
								type: "space-reset",
							},
							(outcome) =>
								Effect.gen(function* () {
									if (
										!(yield* evaluateConditionGateFx({
											definitions,
											origin,
											allow: outcome.enable,
											veto: outcome.disable,
											runtime,
											subjectItemId: ownerItemId,

											contextRuntime,
										})).active
									)
										return undefined;
									return {
										type: "space-reset",
										space:
											outcome.targetSpaceUid === undefined
												? origin.space
												: readSpaceInstanceIdFn({
														spaceUid: outcome.targetSpaceUid,
													}),
										spaceUid: outcome.spaceUid,
									} satisfies ResolvedOutcome.SpaceReset;
								}),
						)
						.exhaustive(),
			);
			rolls.push({
				origin,
				outcome: results.filter((result) => result !== undefined),
			});
		}
		return {
			roll: rolls,
		} satisfies resolveOutcomeTableFx.Result;
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
});
