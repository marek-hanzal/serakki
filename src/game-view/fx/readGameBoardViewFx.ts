import { Effect } from "effect";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { readGameBoardActorsFx } from "~/game-view/fx/readGameBoardActorsFx";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

/** One pinned semantic Board read serves both the subscribed scene and explicit diagnostics. */
export const readGameBoardViewFx = Effect.fnUntraced(function* ({
	runtime,
	space = runtime.currentSpace,
	boardEpoch,
	navigationNotice = null,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly space?: RuntimeIdSchema.Type;
	readonly boardEpoch: number;
	readonly navigationNotice?: GameViewSchema.NavigationNotice | null;
}) {
	return yield* Effect.gen(function* () {
		const config = yield* GameConfigFx;
		const definition = config.spaces.find(
			({ uid }) => uid === runtime.spaces.find((row) => row.id === space)?.activeDef,
		);
		if (definition === undefined)
			return yield* new SpaceNotFoundError({
				space,
				spaceUid: runtime.spaces.find((row) => row.id === space)?.activeDef,
			});
		const state = runtime.atmosphereBySpace?.[space];
		const transition = state?.transition;
		const environment: GameViewSchema.Environment = {
			atmosphereUid: state?.atmosphereUid ?? definition.atmosphereUid ?? null,
			...(transition === undefined
				? {}
				: {
						transition: {
							progress: transition.elapsed / transition.duration,
							fromAtmosphereUid: transition.fromAtmosphereUid,
						},
					}),
		};
		return {
			boardEpoch,
			space,
			spaceUid: definition.uid,
			navigationNotice,
			actors: yield* readGameBoardActorsFx({
				runtime,
				space,
			}),
			environment,
		} satisfies GameViewSchema.Board;
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
});
