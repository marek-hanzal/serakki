import { Effect } from "effect";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { readGameBoardActorsFx } from "~/game-view/fx/readGameBoardActorsFx";

/** One pinned semantic Board read serves both the subscribed scene and explicit diagnostics. */
export const readGameBoardViewFx = Effect.fnUntraced(function* ({
	runtime,
	space = runtime.currentSpace,
	boardEpoch,
	assignmentRevision,
	navigationNotice = null,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly space?: string;
	readonly boardEpoch: number;
	readonly assignmentRevision: number;
	readonly navigationNotice?: GameViewSchema.NavigationNotice | null;
}) {
	return yield* Effect.gen(function* () {
		const config = yield* GameConfigFx;
		const definition = config.spaces.find(
			({ uid }) => uid === runtime.spaceUidByInstance[space],
		);
		if (definition === undefined)
			return yield* new SpaceNotFoundError({
				space,
				spaceUid: runtime.spaceUidByInstance[space],
			});
		const state = runtime.atmosphereBySpace?.[space];
		const transition = state?.transition;
		const environment: GameViewSchema.Environment = {
			atmosphereUid: state?.atmosphereUid ?? definition.atmosphereUid ?? null,
			assignmentRevision,
			...(transition === undefined
				? {}
				: {
						transition: {
							progress: transition.elapsed / transition.duration,
							sweep: transition.sweep,
							source:
								transition.blend === undefined
									? {
											kind: "atmosphere",
											atmosphereUid: transition.fromAtmosphereUid,
										}
									: {
											kind: "blend",
											blend: transition.blend,
										},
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
