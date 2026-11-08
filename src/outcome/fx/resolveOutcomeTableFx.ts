import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { resolveMoveOutcomeFx } from "./resolveMoveOutcomeFx";
import { resolveOrderOutcomeFx } from "./resolveOrderOutcomeFx";
import type { OrderReferenceError } from "~/outcome/error/OrderReferenceError";
import { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { resolveCounterOutcomeFx } from "./resolveCounterOutcomeFx";
import { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { Effect } from "effect";
import { NonExhaustiveError } from "ts-pattern";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { selectOutcomeSetFx } from "./selectOutcomeSetFx";
import { rollFx } from "./rollFx";
import { resolveItemOutcomeFx } from "./resolveItemOutcomeFx";
import { resolveSpaceOutcomeFx } from "./resolveSpaceOutcomeFx";

export namespace resolveOutcomeTableFx {
	export type Props = {
		readonly definitions: evaluateConditionFx.Props["definitions"];
		readonly ownerItemId?: IdSchema.Type;
		readonly origin: BoardLocationSchema.Type;
		readonly placementOrigin?: BoardLocationSchema.Type;
		readonly interactionTargetItemId?: IdSchema.Type;
		readonly contextRuntime?: RuntimeSchema.Type;
		readonly subject?: RuntimeItemSchema.Type;
		readonly outcome: OutcomePlanSchema.Type;
	};
	export interface Result {
		readonly origin: BoardLocationSchema.Type;
		readonly placementOrigin: BoardLocationSchema.Type;
		readonly outcome: readonly ResolvedOutcome[];
	}
}

/** Resolves chance groups and their leaves in draw order, retaining one context for application. */
export const resolveOutcomeTableFx = Effect.fnUntraced(function* ({
	definitions,
	origin,
	contextRuntime,
	subject,
	outcome,
	ownerItemId,
	placementOrigin = origin,
	interactionTargetItemId,
}: resolveOutcomeTableFx.Props) {
	const runtime = yield* readRuntimeFx();
	return yield* Effect.gen(function* () {
		const resolvedOutcomes: ResolvedOutcome[] = [];
		const resolved: resolveOutcomeTableFx.Result = {
			origin,
			placementOrigin,
			outcome: resolvedOutcomes,
		};
		const selected =
			outcome.type === "roll-set"
				? yield* selectOutcomeSetFx({
						definitions,
						set: outcome.sets,
						subjectItemId: ownerItemId,
						origin,
						contextRuntime,
						subject,
					})
				: outcome;
		if (selected === undefined) return resolved;
		const appendGroupFx = Effect.fnUntraced(function* (
			selectedOutcomes: readonly OutcomeSchema.Type[],
		) {
			const results = yield* Effect.forEach(
				selectedOutcomes,
				(
					entry,
				): Effect.Effect<
					ResolvedOutcome | undefined,
					| evaluateConditionFx.Error
					| CounterEvaluationError
					| OutcomeContextError
					| OrderReferenceError,
					RuntimeFx | GameConfigFx
				> =>
					Effect.gen(function* () {
						// Remove/Replace require Self even when their Available gate rejects.
						const operation = yield* Effect.gen(function* () {
							if (
								entry.type !== "remove" &&
								entry.type !== "replace" &&
								entry.type !== "counter-transfer"
							)
								return entry;
							if (ownerItemId === undefined)
								return yield* new OutcomeContextError({
									reason: "missing-self",
								});
							return {
								...entry,
								ownerItemId,
							};
						});
						if (
							operation.available !== undefined &&
							!(yield* evaluateConditionGateFx({
								explain: false,
								definitions,
								origin,
								conditionUid: operation.available,
								runtime,
								subjectItemId: ownerItemId,
								contextRuntime,
								subject,
							})).active
						)
							return undefined;
						switch (operation.type) {
							case "counter-transfer": {
								const config = yield* GameConfigFx;
								if (
									!config.counters.some(({ uid }) => uid === operation.counterUid)
								)
									return yield* new CounterEvaluationError({
										counterUid: operation.counterUid,
										reason: "missing-counter",
									});
								return {
									type: "counter-transfer",
									ownerItemId: operation.ownerItemId,
									counterUid: operation.counterUid,
								} satisfies ResolvedOutcome.CounterTransfer;
							}
							case "move": {
								return yield* resolveMoveOutcomeFx({
									outcome: operation,
									contextRuntime,
									subject,
									subjectItemId: ownerItemId,
								});
							}
							case "order": {
								return yield* resolveOrderOutcomeFx({
									outcome: operation,
									origin,
									contextRuntime,
									subject,
									subjectItemId: ownerItemId,
								});
							}
							case "counter": {
								return yield* resolveCounterOutcomeFx({
									outcome: operation,
									contextRuntime,
									subject,
									subjectItemId: ownerItemId,
								});
							}
							case "replace": {
								const { ownerItemId, itemUid } = operation;
								return yield* Effect.succeed({
									type: "replace",
									ownerItemId,
									itemUid,
								} satisfies ResolvedOutcome.Replace);
							}
							case "remove": {
								const { ownerItemId } = operation;
								return yield* Effect.succeed({
									type: "remove",
									ownerItemId,
								} satisfies ResolvedOutcome.Remove);
							}
							case "item": {
								return yield* resolveItemOutcomeFx({
									subjectItemId: ownerItemId,
									outcome: operation,
									interactionTargetItemId,
								});
							}
							case "space": {
								return yield* resolveSpaceOutcomeFx({
									ownerItemId,
									outcome: operation,
								});
							}
							case "atmosphere": {
								const { atmosphereUid, duration } = operation;
								return yield* Effect.succeed({
									type: "atmosphere",
									space: origin.space,
									atmosphereUid,
									duration,
								} satisfies ResolvedOutcome.Atmosphere);
							}
							case "time": {
								const { time } = operation;
								return yield* Effect.succeed({
									type: "time",
									time,
								} satisfies ResolvedOutcome.Time);
							}
							case "playlist": {
								const { playlistUid } = operation;
								return yield* Effect.succeed({
									type: "playlist",
									playlistUid,
								} satisfies ResolvedOutcome.Playlist);
							}
							case "space-reset": {
								return yield* Effect.succeed({
									type: "space-reset",
									space:
										operation.targetSpaceUid === undefined
											? origin.space
											: readSpaceInstanceIdFn({
													spaceUid: operation.targetSpaceUid,
												}),
									spaceUid: operation.spaceUid,
								} satisfies ResolvedOutcome.SpaceReset);
							}
							default:
								throw new NonExhaustiveError(operation satisfies never);
						}
					}),
			);
			for (const result of results) {
				if (result !== undefined) resolvedOutcomes.push(result);
			}
		});
		switch (selected.type) {
			case "sequence": {
				const { outcome } = selected;
				yield* appendGroupFx(outcome);
				break;
			}
			case "roll": {
				const { roll } = selected;
				yield* Effect.gen(function* () {
					for (const entry of roll) {
						const outcomes = yield* rollFx({
							roll: entry,
						});
						yield* appendGroupFx(outcomes);
					}
				});
				break;
			}
			default:
				throw new NonExhaustiveError(selected satisfies never);
		}
		return resolved;
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
});
