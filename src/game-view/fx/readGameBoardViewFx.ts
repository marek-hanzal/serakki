import { Effect } from "effect";
import { match } from "ts-pattern";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { readGameBoardActorsFx } from "~/game-view/fx/readGameBoardActorsFx";
import { readGameItemMaterialFx } from "~/game-view/fx/readGameItemMaterialFx";

/** One pinned semantic Board read serves both the subscribed scene and explicit diagnostics. */
export const readGameBoardViewFx = Effect.fn("readGameBoardViewFx")(function* ({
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
		const deliveries: GameViewSchema.Delivery[] = [];
		for (const item of runtime.items) {
			const location = item.location;
			if (location.scope !== "delivery" || location.origin.space !== space) continue;
			const target =
				location.phase === "outbound"
					? runtime.items.find(({ id }) => id === location.target.ownerItemId)
					: undefined;
			deliveries.push({
				itemId: item.id,
				itemUid: item.item.uid,
				materialUid: yield* readGameItemMaterialFx({
					item: item.item,
					subject: {
						item,
						runtime,
					},
				}),
				generation: location.generation,
				phase: location.phase,
				origin: location.origin,
				destination: match(location)
					.with(
						{
							phase: "returning",
						},
						({ origin }) => origin,
					)
					.with(
						{
							phase: "outbound",
						},
						() => (target?.location.scope === "board" ? target.location : null),
					)
					.exhaustive(),
				...(location.phase === "outbound"
					? {
							targetItemId: location.target.ownerItemId,
						}
					: {}),
			});
		}
		return {
			boardEpoch,
			space,
			spaceUid: definition.uid,
			navigationNotice,
			actors: yield* readGameBoardActorsFx({
				runtime,
				space,
			}),
			deliveries,
			environment,
		} satisfies GameViewSchema.Board;
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
});
