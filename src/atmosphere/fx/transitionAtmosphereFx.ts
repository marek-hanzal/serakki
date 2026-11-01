import { Effect } from "effect";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { AtmosphereTransitionCommandSchema } from "~/atmosphere/schema/AtmosphereTransitionCommandSchema";
import { transitionAtmosphereRuntimeFx } from "~/atmosphere/fx/transitionAtmosphereRuntimeFx";

/** Serialized, save-backed environment command using the same draft owner as authored Outcomes. */
export const transitionAtmosphereFx = Effect.fn("transitionAtmosphereFx")(function* (
	input: AtmosphereTransitionCommandSchema.Type,
) {
	const parsed = AtmosphereTransitionCommandSchema.safeParse(input);
	if (!parsed.success) return yield* Effect.fail(parsed.error);
	yield* modifyRuntimeFx((runtime) =>
		Effect.map(
			transitionAtmosphereRuntimeFx({
				runtime,
				command: parsed.data,
			}),
			(next) =>
				[
					undefined,
					next,
				] as const,
		),
	);
});
