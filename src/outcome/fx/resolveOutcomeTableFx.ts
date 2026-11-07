import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { requiresLineSelectionFn } from "~/outcome/fn/requiresLineSelectionFn";
import { resolveLockOutcomeFx } from "./resolveLockOutcomeFx";
import { resolveMoveOutcomeFx } from "./resolveMoveOutcomeFx";
import { resolveOrderOutcomeFx } from "./resolveOrderOutcomeFx";
import type { OrderReferenceError } from "~/outcome/error/OrderReferenceError";
import type { DropTargetReferenceError } from "~/outcome/error/DropTargetReferenceError";
import type { SpaceExecutionIdentity } from "~/space/type/SpaceExecutionIdentity";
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
import type { LineSelection } from "~/production-line/type/LineSelection";
import type { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";

export namespace resolveOutcomeTableFx {
	export type Props = {
		readonly definitions: evaluateConditionFx.Props["definitions"];
		readonly ownerItemId?: IdSchema.Type;
		readonly spaceExecution?: SpaceExecutionIdentity;
		readonly origin: BoardLocationSchema.Type;
		readonly placementOrigin?: BoardLocationSchema.Type;
		readonly interactionTargetItemId?: IdSchema.Type;
		readonly contextRuntime?: RuntimeSchema.Type;
		readonly subject?: RuntimeItemSchema.Type;
	} & (
		| {
				readonly outcome: OutcomePlanSchema.Type;
				readonly selection?: LineSelection;
				readonly direct?: never;
		  }
		| {
				readonly outcome: DirectOutcomePlanSchema.Type;
				readonly selection?: never;
				readonly direct: true;
		  }
	);
	export interface Result {
		readonly origin: BoardLocationSchema.Type;
		readonly placementOrigin: BoardLocationSchema.Type;
		readonly spaceExecution?: SpaceExecutionIdentity;
		readonly outcome: readonly ResolvedOutcome[];
		readonly unavailable?: true;
	}
}

/** Resolves chance groups and their leaves in draw order, retaining one context for application. */
export const resolveOutcomeTableFx = Effect.fnUntraced(function* ({
	definitions,
	selection,
	direct,
	spaceExecution,
	origin,
	contextRuntime,
	subject,
	outcome,
	ownerItemId,
	placementOrigin = origin,
	interactionTargetItemId,
}: resolveOutcomeTableFx.Props) {
	if (selection === undefined && !direct && requiresLineSelectionFn(outcome))
		return yield* new OutcomeContextError({
			reason: "missing-line-selection",
		});
	const runtime = yield* readRuntimeFx();
	return yield* Effect.gen(function* () {
		const resolvedOutcomes: ResolvedOutcome[] = [];
		const resolved: resolveOutcomeTableFx.Result = {
			origin,
			placementOrigin,
			spaceExecution,
			outcome: resolvedOutcomes,
		};
		if (direct === true && outcome.available !== undefined) {
			const { active } = yield* evaluateConditionGateFx({
				explain: false,
				definitions,
				origin,
				conditionUid: outcome.available,
				runtime,
				subjectItemId: ownerItemId,
				contextRuntime,
				subject,
			});
			if (!active)
				return {
					...resolved,
					unavailable: true,
				} satisfies resolveOutcomeTableFx.Result;
		}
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
					| OrderReferenceError
					| DropTargetReferenceError,
					RuntimeFx | GameConfigFx
				> =>
					match(entry)
						.with(
							{
								type: "lock",
							},
							(outcome) =>
								resolveLockOutcomeFx({
									outcome,
									selection,
									definitions,
									origin,
									subjectItemId: ownerItemId,
									subject,
									contextRuntime,
								}),
						)
						.with(
							{
								type: "move",
							},
							(outcome) =>
								resolveMoveOutcomeFx({
									outcome,
									definitions,
									origin,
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
									definitions,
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
									definitions,
									origin,
									contextRuntime,
									subject,
									subjectItemId: ownerItemId,
								}),
						)
						.with(
							{
								type: "replace",
							},
							{
								type: "remove",
							},
							(outcome) =>
								Effect.gen(function* () {
									if (ownerItemId === undefined)
										return yield* new OutcomeContextError({
											reason: "missing-self",
										});

									if (
										outcome.available !== undefined &&
										!(yield* evaluateConditionGateFx({
											explain: false,
											definitions,
											origin,
											conditionUid: outcome.available,

											runtime,
											subjectItemId: ownerItemId,

											contextRuntime,
											subject,
										})).active
									)
										return undefined;
									return match(outcome)
										.with(
											{
												type: "replace",
											},
											(outcome) =>
												({
													type: outcome.type,
													ownerItemId,
													itemUid: outcome.itemUid,
												}) satisfies ResolvedOutcome.Replace,
										)
										.with(
											{
												type: "remove",
											},
											(outcome) =>
												({
													type: outcome.type,
													ownerItemId,
												}) satisfies ResolvedOutcome.Remove,
										)
										.exhaustive();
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
									subject,
									interactionTargetItemId,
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
									subject,
								}),
						)
						.with(
							{
								type: "atmosphere",
							},
							{
								type: "playlist",
							},
							{
								type: "time",
							},
							(outcome) =>
								Effect.gen(function* () {
									if (
										outcome.available !== undefined &&
										!(yield* evaluateConditionGateFx({
											explain: false,
											definitions,
											origin,
											conditionUid: outcome.available,

											runtime,
											subjectItemId: ownerItemId,

											contextRuntime,
											subject,
										})).active
									)
										return undefined;
									return match(outcome)
										.with(
											{
												type: "atmosphere",
											},
											({ atmosphereUid }) =>
												({
													type: "atmosphere",
													space: origin.space,
													atmosphereUid,
												}) satisfies ResolvedOutcome.Atmosphere,
										)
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
										outcome.available !== undefined &&
										!(yield* evaluateConditionGateFx({
											explain: false,
											definitions,
											origin,
											conditionUid: outcome.available,

											runtime,
											subjectItemId: ownerItemId,

											contextRuntime,
											subject,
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
