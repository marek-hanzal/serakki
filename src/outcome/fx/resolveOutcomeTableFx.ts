import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { resolveMoveOutcomeFx } from "./resolveMoveOutcomeFx";
import { resolveOrderOutcomeFx } from "./resolveOrderOutcomeFx";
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
			for (const entry of selectedOutcomes) {
				// Self admission precedes Available even when that gate would reject the leaf.
				const operation =
					entry.type === "remove" ||
					entry.type === "replace" ||
					entry.type === "counter-transfer"
						? {
								...entry,
								ownerItemId:
									ownerItemId === undefined
										? yield* new OutcomeContextError({
												reason: "missing-self",
											})
										: ownerItemId,
							}
						: entry;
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
					continue;
				let result: ResolvedOutcome | undefined;
				switch (operation.type) {
					case "counter-transfer": {
						const config = yield* GameConfigFx;
						if (!config.counters.some(({ uid }) => uid === operation.counterUid))
							return yield* new CounterEvaluationError({
								counterUid: operation.counterUid,
								reason: "missing-counter",
							});
						result = {
							type: "counter-transfer",
							ownerItemId: operation.ownerItemId,
							counterUid: operation.counterUid,
						};
						break;
					}
					case "move": {
						result = yield* resolveMoveOutcomeFx({
							outcome: operation,
							contextRuntime,
							subject,
							subjectItemId: ownerItemId,
						});
						break;
					}
					case "order": {
						result = yield* resolveOrderOutcomeFx({
							outcome: operation,
							origin,
							contextRuntime,
							subject,
							subjectItemId: ownerItemId,
						});
						break;
					}
					case "counter": {
						result = yield* resolveCounterOutcomeFx({
							outcome: operation,
							contextRuntime,
							subject,
							subjectItemId: ownerItemId,
						});
						break;
					}
					case "replace": {
						result = {
							type: "replace",
							ownerItemId: operation.ownerItemId,
							itemUid: operation.itemUid,
						};
						break;
					}
					case "remove": {
						result = {
							type: "remove",
							ownerItemId: operation.ownerItemId,
						};
						break;
					}
					case "item": {
						result = yield* resolveItemOutcomeFx({
							origin,
							subjectItemId: ownerItemId,
							outcome: operation,
							interactionTargetItemId,
						});
						break;
					}
					case "space": {
						result = yield* resolveSpaceOutcomeFx({
							ownerItemId,
							outcome: operation,
						});
						break;
					}
					case "atmosphere": {
						result = {
							type: "atmosphere",
							space: origin.space,
							atmosphereUid: operation.atmosphereUid,
							duration: operation.duration,
						};
						break;
					}
					case "time": {
						result = {
							type: "time",
							time: operation.time,
						};
						break;
					}
					case "playlist": {
						result = {
							type: "playlist",
							playlistUid: operation.playlistUid,
						};
						break;
					}
					case "space-reset": {
						result = {
							type: "space-reset",
							space:
								operation.targetSpaceUid === undefined
									? origin.space
									: readSpaceInstanceIdFn({
											spaceUid: operation.targetSpaceUid,
										}),
							spaceUid: operation.spaceUid,
						};
						break;
					}
					default:
						throw new NonExhaustiveError(operation satisfies never);
				}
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
				for (const entry of roll) {
					const outcomes = yield* rollFx({
						roll: entry,
					});
					yield* appendGroupFx(outcomes);
				}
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
