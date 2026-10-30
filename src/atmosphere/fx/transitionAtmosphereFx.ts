import { Effect } from "effect";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { AtmosphereTransitionCommandSchema } from "~/atmosphere/schema/AtmosphereTransitionCommandSchema";
import { AtmosphereTransitionError } from "~/atmosphere/error/AtmosphereTransitionError";
import { readSpaceAtmosphereFn } from "~/atmosphere/fn/readSpaceAtmosphereFn";

/** Serialized, save-backed environment command. A running front must settle before another timed front begins. */
export const transitionAtmosphereFx = Effect.fn("transitionAtmosphereFx")(function* (
	input: AtmosphereTransitionCommandSchema.Type,
) {
	const parsed = AtmosphereTransitionCommandSchema.safeParse(input);
	if (!parsed.success) return yield* Effect.fail(parsed.error);
	const command = parsed.data;
	const config = yield* GameConfigFx;
	yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const failFx = (reason: AtmosphereTransitionError["reason"]) =>
				Effect.fail(
					new AtmosphereTransitionError({
						reason,
						space: command.space,
						atmosphereUid: command.atmosphereUid,
					}),
				);
			if (!config.atmospheres.some((a) => a.uid === command.atmosphereUid))
				return yield* failFx("missing-atmosphere");
			if (runtime.spaceUidByInstance[command.space] === undefined)
				return yield* failFx("missing-space");
			if (
				runtime.atmosphereBySpace?.[command.space]?.transition !== undefined &&
				command.duration > 0
			)
				return yield* failFx("transition-active");
			const previous = readSpaceAtmosphereFn({
				config,
				runtime,
				space: command.space,
			});
			if (
				previous.atmosphereUid === command.atmosphereUid &&
				previous.transition === undefined
			)
				return [
					undefined,
					runtime,
				] as const;
			return [
				undefined,
				{
					...runtime,
					atmosphereBySpace: {
						...runtime.atmosphereBySpace,
						[command.space]: {
							atmosphereUid: command.atmosphereUid,
							...(command.duration === 0
								? {}
								: {
										transition: {
											fromAtmosphereUid: previous.atmosphereUid,
											duration: command.duration,
											elapsed: 0,
											sweep: command.sweep,
										},
									}),
						},
					},
				},
			] as const;
		}),
	);
});
