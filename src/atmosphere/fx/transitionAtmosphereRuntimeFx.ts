import type { AtmosphereTransitionBlendSchema } from "~/atmosphere/schema/AtmosphereTransitionBlendSchema";
import { readAtmosphereSweepFn } from "~/atmosphere/fn/readAtmosphereSweepFn";
import { Effect } from "effect";
import { match, P } from "ts-pattern";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { AtmosphereTransitionCommandSchema } from "~/atmosphere/schema/AtmosphereTransitionCommandSchema";
import { AtmosphereTransitionError } from "~/atmosphere/error/AtmosphereTransitionError";
import { readSpaceAtmosphereFn } from "~/atmosphere/fn/readSpaceAtmosphereFn";

type Transition = NonNullable<
	NonNullable<RuntimeSchema.Type["atmosphereBySpace"]>[string]["transition"]
>;

const blendSourceFn = (
	atmosphereUid: string,
	transition: Transition,
	source: AtmosphereTransitionBlendSchema.Type,
): AtmosphereTransitionBlendSchema.Type => {
	const progress = readAtmosphereSweepFn(
		transition.elapsed / transition.duration,
		transition.sweep,
		{
			x: 0.5,
			y: 0.5,
			aspectRatio: 1,
		},
	);
	const weights = new Map(
		source.atmospheres.map((entry) => [
			entry.atmosphereUid,
			entry.weight * (1 - progress),
		]),
	);
	weights.set(atmosphereUid, (weights.get(atmosphereUid) ?? 0) + progress);
	return {
		atmospheres: [
			...weights,
		]
			.filter(([, weight]) => weight > 0)
			.map(([atmosphereUid, weight]) => ({
				atmosphereUid,
				weight: Math.min(1, weight),
			})),
		...(source.front === undefined || source.front.weight * (1 - progress) === 0
			? {}
			: {
					front: {
						...source.front,
						weight: source.front.weight * (1 - progress),
					},
				}),
	};
};

/** Outcome fronts are uniform, so retargeting only rescales a finite palette. The first spatial front stays one frozen term. */
const captureSourceFn = (
	atmosphereUid: string,
	transition: Transition,
):
	| {
			readonly fromAtmosphereUid: string;
			readonly blend?: never;
	  }
	| {
			readonly blend: AtmosphereTransitionBlendSchema.Type;
			readonly fromAtmosphereUid?: never;
	  } =>
	match(transition)
		.with(
			{
				blend: P.select(P.nonNullable),
			},
			(blend) => ({
				blend:
					transition.elapsed === 0
						? blend
						: blendSourceFn(atmosphereUid, transition, blend),
			}),
		)
		.with(
			{
				fromAtmosphereUid: P.select(P.string),
			},
			(fromAtmosphereUid) => {
				if (transition.elapsed === 0)
					return {
						fromAtmosphereUid,
					};
				if (transition.sweep.angle !== null)
					return {
						blend: {
							atmospheres: [],
							front: {
								fromAtmosphereUid,
								atmosphereUid,
								progress: transition.elapsed / transition.duration,
								sweep: transition.sweep,
								weight: 1,
							},
						},
					};
				return {
					blend: blendSourceFn(atmosphereUid, transition, {
						atmospheres: [
							{
								atmosphereUid: fromAtmosphereUid,
								weight: 1,
							},
						],
						front: undefined,
					}),
				};
			},
		)
		.exhaustive();

/** Applies an admitted command to the caller's unpublished draft; it never initializes a room. */
export const transitionAtmosphereRuntimeFx = Effect.fn("transitionAtmosphereRuntimeFx")(function* ({
	runtime,
	command,
	retarget = false,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly command: AtmosphereTransitionCommandSchema.Type;
	readonly retarget?: boolean;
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
	// Reapplication preserves an existing front and its elapsed progress.
	if (previous.atmosphereUid === command.atmosphereUid) return runtime;
	const state = runtime.atmosphereBySpace?.[command.space];
	const transition = state?.transition;
	if (transition !== undefined && command.duration > 0 && !retarget)
		return yield* failFx("transition-active");
	const source =
		retarget && transition !== undefined && state !== undefined
			? captureSourceFn(state.atmosphereUid, transition)
			: {
					fromAtmosphereUid: previous.atmosphereUid,
				};
	const nextTransition = match(source)
		.returnType<Transition>()
		.with(
			{
				fromAtmosphereUid: P.select(P.string),
			},
			(fromAtmosphereUid) => ({
				fromAtmosphereUid,
				duration: command.duration,
				elapsed: 0,
				sweep: command.sweep,
			}),
		)
		.with(
			{
				blend: P.select(P.nonNullable),
			},
			(blend) => ({
				blend,
				duration: command.duration,
				elapsed: 0,
				sweep: {
					...command.sweep,
					angle: null,
				},
			}),
		)
		.exhaustive();
	return {
		...runtime,
		atmosphereBySpace: {
			...runtime.atmosphereBySpace,
			[command.space]: {
				atmosphereUid: command.atmosphereUid,
				...(command.duration === 0
					? {}
					: {
							transition: nextTransition,
						}),
			},
		},
	} satisfies RuntimeSchema.Type;
});
