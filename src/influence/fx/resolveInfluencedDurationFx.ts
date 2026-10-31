import { Effect } from "effect";
import { isMatching, match, P } from "ts-pattern";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { evaluateInfluenceFx } from "~/influence/fx/evaluateInfluenceFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

export namespace resolveInfluencedDurationFx {
	export interface Props {
		readonly durationMs: TimeSchema.Type;
		readonly definitions: evaluateInfluenceFx.Props["definitions"];
		readonly influenceUids: readonly IdSchema.Type[];
		readonly runtime: RuntimeSchema.Type;
		readonly origin?: BoardLocationSchema.Type;
		readonly subjectItemId?: IdSchema.Type;
	}
}

const resolveDurationFn = (
	durationMs: TimeSchema.Type,
	influences: readonly evaluateInfluenceFx.Result[],
): TimeSchema.Type | undefined => {
	let scaledDurationMs = durationMs;
	let adjustmentMs = 0;
	for (const { influence, condition } of influences) {
		if (
			!isMatching(
				{
					type: P.union("duration-multiplier", "duration-adjustment"),
				},
				influence.modifier,
			)
		)
			return undefined;
		if (!condition.active) continue;
		match(influence.modifier)
			.with(
				{
					type: "duration-multiplier",
				},
				(modifier) => {
					scaledDurationMs *= modifier.multiplier;
				},
			)
			.with(
				{
					type: "duration-adjustment",
				},
				(modifier) => {
					adjustmentMs += modifier.adjustMs;
				},
			)
			.exhaustive();
	}
	const result = TimeSchema.safeParse(Math.max(0, Math.ceil(scaledDurationMs + adjustmentMs)));
	return result.success ? result.data : undefined;
};

/** One snapshot owns all requirements; an unrepresentable combination admits no new work. */
export const resolveInfluencedDurationFx = Effect.fn("resolveInfluencedDurationFx")(function* ({
	durationMs,
	definitions,
	influenceUids,
	runtime,
	origin,
	subjectItemId,
}: resolveInfluencedDurationFx.Props) {
	if (influenceUids.length === 0) return durationMs;
	const influences = yield* Effect.forEach(influenceUids, (influenceUid) =>
		evaluateInfluenceFx({
			influenceUid,
			definitions,
			origin,
			subjectItemId,
		}),
	).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
	return resolveDurationFn(durationMs, influences);
});
