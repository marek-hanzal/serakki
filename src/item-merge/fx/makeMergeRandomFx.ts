import { Effect, Random } from "effect";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
import { MergeRandomSeedFx } from "~/item-merge/context/MergeRandomSeedFx";

/** Bump only when intentionally changing directional-merge random compatibility. */
const MergeRandomVersion = 7;

export const makeMergeRandomFx = Effect.fn("makeMergeRandomFx")(function* <
	Result,
	Error,
	Requirements,
>({
	program,
	rule,
	ruleIndex,
	source,
	target,
}: {
	readonly program: Effect.Effect<Result, Error, Requirements>;
	readonly rule: MergeSchema.Type;
	readonly ruleIndex: number;
	readonly source: RuntimeItemSchema.Type;
	readonly target: RuntimeItemSchema.Type;
}) {
	const inheritedSeedFx = yield* MergeRandomSeedFx;
	if (inheritedSeedFx !== undefined)
		return yield* program.pipe(
			Random.withSeed(`serakki:placement-merge:v1:${yield* inheritedSeedFx}`),
		);
	// Seed tags are stable gameplay identity; renaming an operation must not reroll outcome.
	const owner = rule.on === "received" ? target : source;

	return yield* program.pipe(
		Random.withSeed(
			[
				"serakki:merge",
				`v${MergeRandomVersion}`,
				source.id,
				owner.mergeSequence ?? 0,
				source.item.uid,
				target.id,
				target.item.uid,
				ruleIndex,
				rule.uid,
				rule.on,
				rule.first,
			].join(":"),
		),
	);
});
