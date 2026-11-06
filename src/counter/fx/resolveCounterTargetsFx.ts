import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import type { ExactItemTargetSchema } from "~/item-query/schema/ExactItemTargetSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { queryFx } from "~/item-query/fx/queryFx";

export namespace resolveCounterTargetsFx {
	export interface Props {
		readonly target: ExactItemTargetSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly contextRuntime?: RuntimeSchema.Type;
		readonly subject?: RuntimeItemSchema.Type;
		readonly subjectItemId?: string;
		readonly origin?: BoardLocationSchema.Type;
	}
}
/** Exact self may be newborn; physical queries retain the caller's pinned population. */
export const resolveCounterTargetsFx = Effect.fnUntraced(function* ({
	target,
	runtime,
	contextRuntime,
	subject: suppliedSubject,
	subjectItemId,
	origin,
}: resolveCounterTargetsFx.Props) {
	if (suppliedSubject !== undefined && suppliedSubject.id !== subjectItemId)
		return yield* new CounterEvaluationError({
			itemId: subjectItemId,
			reason: "invalid-subject",
		});
	return yield* match(target)
		.with(
			{
				type: "self",
			},
			() =>
				Effect.gen(function* () {
					const subject =
						suppliedSubject ??
						runtime.items.find((item) => item.id === subjectItemId) ??
						contextRuntime?.items.find((item) => item.id === subjectItemId);
					if (subject === undefined)
						return yield* new CounterEvaluationError({
							itemId: subjectItemId,
							reason: "missing-subject",
						});
					return [
						subject,
					];
				}),
		)
		.with(
			{
				type: "query",
			},
			({ itemUid, distance }) =>
				Effect.gen(function* () {
					if (origin === undefined)
						return yield* new CounterEvaluationError({
							itemId: subjectItemId,
							reason: "missing-origin",
						});
					return yield* queryFx({
						candidates: "physical",
						origin,
						query: {
							selector: {
								type: "item",
								itemUid,
							},
							distance,
						},
					}).pipe(
						Effect.provideService(RuntimeFx, {
							read: Effect.succeed(runtime),
						}),
					);
				}),
		)
		.exhaustive();
});
