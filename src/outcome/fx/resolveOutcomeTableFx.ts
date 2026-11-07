import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { resolveMoveOutcomeFx } from "./resolveMoveOutcomeFx";
import { resolveOrderOutcomeFx } from "./resolveOrderOutcomeFx";
import type { OrderReferenceError } from "~/outcome/error/OrderReferenceError";
import { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { resolveCounterOutcomeFx } from "./resolveCounterOutcomeFx";
import type { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { Effect } from "effect";
import { match } from "ts-pattern";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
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
		const selected = yield* match(outcome)
			.with(
				{
					type: "roll-set",
				},
				({ sets }) =>
					selectOutcomeSetFx({
						definitions,
						set: sets,
						subjectItemId: ownerItemId,
						origin,
						contextRuntime,
						subject,
					}),
			)
			.otherwise((outcome) => Effect.succeed(outcome));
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
						const operation = yield* match(entry)
							.with(
								{
									type: "remove",
								},
								{
									type: "replace",
								},
								(outcome) =>
									ownerItemId === undefined
										? Effect.fail(
												new OutcomeContextError({
													reason: "missing-self",
												}),
											)
										: Effect.succeed({
												...outcome,
												ownerItemId,
											}),
							)
							.otherwise((outcome) => Effect.succeed(outcome));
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
						return yield* match(operation)
							.with(
								{
									type: "move",
								},
								(outcome) =>
									resolveMoveOutcomeFx({
										outcome,
										contextRuntime,
										subject,
										subjectItemId: ownerItemId,
									}),
							)
							.with(
								{
									type: "order",
								},
								(outcome) =>
									resolveOrderOutcomeFx({
										outcome,
										origin,
										contextRuntime,
										subject,
										subjectItemId: ownerItemId,
									}),
							)
							.with(
								{
									type: "counter",
								},
								(outcome) =>
									resolveCounterOutcomeFx({
										outcome,
										contextRuntime,
										subject,
										subjectItemId: ownerItemId,
									}),
							)
							.with(
								{
									type: "replace",
								},
								({ ownerItemId, itemUid }) =>
									Effect.succeed({
										type: "replace",
										ownerItemId,
										itemUid,
									} satisfies ResolvedOutcome.Replace),
							)
							.with(
								{
									type: "remove",
								},
								({ ownerItemId }) =>
									Effect.succeed({
										type: "remove",
										ownerItemId,
									} satisfies ResolvedOutcome.Remove),
							)
							.with(
								{
									type: "item",
								},
								(outcome) =>
									resolveItemOutcomeFx({
										subjectItemId: ownerItemId,
										outcome,
										interactionTargetItemId,
									}),
							)
							.with(
								{
									type: "space",
								},
								(outcome) =>
									resolveSpaceOutcomeFx({
										ownerItemId,
										outcome,
									}),
							)
							.with(
								{
									type: "atmosphere",
								},
								({ atmosphereUid, duration }) =>
									Effect.succeed({
										type: "atmosphere",
										space: origin.space,
										atmosphereUid,
										duration,
									} satisfies ResolvedOutcome.Atmosphere),
							)
							.with(
								{
									type: "time",
								},
								({ time }) =>
									Effect.succeed({
										type: "time",
										time,
									} satisfies ResolvedOutcome.Time),
							)
							.with(
								{
									type: "playlist",
								},
								({ playlistUid }) =>
									Effect.succeed({
										type: "playlist",
										...(playlistUid === undefined
											? {}
											: {
													playlistUid,
												}),
									} satisfies ResolvedOutcome.Playlist),
							)
							.with(
								{
									type: "space-reset",
								},
								(outcome) =>
									Effect.succeed({
										type: "space-reset",
										space:
											outcome.targetSpaceUid === undefined
												? origin.space
												: readSpaceInstanceIdFn({
														spaceUid: outcome.targetSpaceUid,
													}),
										spaceUid: outcome.spaceUid,
									} satisfies ResolvedOutcome.SpaceReset),
							)
							.exhaustive();
					}),
			);
			for (const result of results) {
				if (result !== undefined) resolvedOutcomes.push(result);
			}
		});
		yield* match(selected)
			.with(
				{
					type: "sequence",
				},
				({ outcome }) => appendGroupFx(outcome),
			)
			.with(
				{
					type: "roll",
				},
				({ roll }) =>
					Effect.gen(function* () {
						for (const entry of roll) {
							const outcomes = yield* rollFx({
								roll: entry,
							});
							yield* appendGroupFx(outcomes);
						}
					}),
			)
			.exhaustive();
		return resolved;
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
});
