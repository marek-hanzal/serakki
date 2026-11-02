import { Effect, Random } from "effect";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { InteractionRandomSeedFx } from "~/item-apply-receive/context/InteractionRandomSeedFx";

/** Version of the deterministic Apply/Receive random stream. */
const InteractionRandomVersion = 8;

export const makeInteractionRandomFx = Effect.fn("makeInteractionRandomFx")(function* <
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
	readonly rule: InteractionSchema.Type;
	readonly ruleIndex: number;
	readonly source: RuntimeItemSchema.Type;
	readonly target: RuntimeItemSchema.Type;
}) {
	const inheritedSeedFx = yield* InteractionRandomSeedFx;
	if (inheritedSeedFx !== undefined)
		return yield* program.pipe(
			Random.withSeed(`serakki:placement-apply-receive:v1:${yield* inheritedSeedFx}`),
		);
	const owner = rule.on === "receive" ? target : source;

	return yield* program.pipe(
		Random.withSeed(
			[
				"serakki:apply-receive",
				`v${InteractionRandomVersion}`,
				source.id,
				owner.interactionSequence ?? 0,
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
