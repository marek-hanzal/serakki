import { Effect, Random } from "effect";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
import { SourceActionSchema } from "~/item-merge/schema/SourceActionSchema";
import { TargetEffectSchema } from "~/item-merge/schema/TargetEffectSchema";
import { MergeRandomSeedFx } from "~/item-merge/context/MergeRandomSeedFx";

/** Bump only when intentionally changing directional-merge random compatibility. */
const MergeRandomVersion = 5;

const readRemainingUnitsSeedFn = (item: RuntimeItemSchema.Type) => {
	return item.remainingUnits ?? item.item.units?.amount ?? "full";
};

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
	const owner = rule.action === "space" ? target : source;
	const actionSeed = rule.action === SourceActionSchema.enum.Spend ? "deposit" : rule.action;
	const effectSeed = rule.effect === TargetEffectSchema.enum.Spend ? "deposit" : rule.effect;
	const result =
		rule.effect === TargetEffectSchema.enum.Replace ||
		rule.effect === TargetEffectSchema.enum.Stack
			? rule.result
			: "none";

	return yield* program.pipe(
		Random.withSeed(
			[
				"serakki:merge",
				`v${MergeRandomVersion}`,
				source.id,
				owner.mergeSequence ?? 0,
				source.item.uid,
				readRemainingUnitsSeedFn(source),
				target.id,
				target.item.uid,
				readRemainingUnitsSeedFn(target),
				ruleIndex,
				actionSeed,
				effectSeed,
				result,
			].join(":"),
		),
	);
});
