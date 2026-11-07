import { Effect } from "effect";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { AtmosphereTransitionCommandSchema } from "~/atmosphere/schema/AtmosphereTransitionCommandSchema";
import { AtmosphereTransitionError } from "~/atmosphere/error/AtmosphereTransitionError";
import { readSpaceAtmosphereFn } from "~/atmosphere/fn/readSpaceAtmosphereFn";

/** Applies an admitted command to the caller's unpublished draft; it never initializes a room. */
export const transitionAtmosphereRuntimeFx = Effect.fnUntraced(function* ({
	runtime,
	command,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly command: AtmosphereTransitionCommandSchema.Type;
}) {
	const config = yield* GameConfigFx;
	const failFx = (reason: AtmosphereTransitionError["reason"]) =>
		Effect.fail(
			new AtmosphereTransitionError({
				reason,
				space: command.space,
				atmosphereUid: command.atmosphereUid,
			}),
		);
	if (!config.atmospheres.some(({ uid }) => uid === command.atmosphereUid))
		return yield* failFx("missing-atmosphere");
	if (!Object.hasOwn(runtime.spaceUidByInstance, command.space))
		return yield* failFx("missing-space");
	const previous = readSpaceAtmosphereFn({
		config,
		runtime,
		space: command.space,
	});
	if (previous.atmosphereUid === undefined) return yield* failFx("missing-atmosphere");
	// Reapplication preserves progress; replacing the target starts from that previous target.
	if (previous.atmosphereUid === command.atmosphereUid) return runtime;
	return {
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
							},
						}),
			},
		},
	} satisfies RuntimeSchema.Type;
});
