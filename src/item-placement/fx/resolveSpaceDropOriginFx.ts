import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Random } from "effect";
import { isMatching, match, P } from "ts-pattern";
import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

/** Prefers a live return portal, then a Previous portal, then the destination center. */
export const resolveSpaceDropOriginFx = Effect.fn("resolveSpaceDropOriginFx")(function* ({
	fromSpace,
	space,
	runtime,
}: {
	readonly fromSpace: BoardLocationSchema.Type["space"];
	readonly space: BoardLocationSchema.Type["space"];
	readonly runtime: RuntimeSchema.Type;
}) {
	const exact: BoardLocationSchema.Type[] = [];
	const previous: BoardLocationSchema.Type[] = [];
	for (const item of runtime.items) {
		if (
			!isMatching(
				{
					scope: "board",
					space,
				},
				item.location,
			)
		)
			continue;
		// Only the first Space merge can receive an incoming item.
		const rule = item.item.merge?.find((merge) =>
			isMatching(
				{
					action: "space",
				},
				merge,
			),
		);
		if (rule === undefined) continue;
		const destination = rule.space;
		if (destination === "previous") {
			previous.push(item.location);
			continue;
		}
		const returnSpace = match(destination)
			.with(
				{
					type: "space",
					spaceUid: P.select(),
				},
				(spaceUid) =>
					readSpaceInstanceIdFn({
						spaceUid,
					}),
			)
			.with(
				{
					type: "inventory",
					spaceUid: P.select(),
				},
				(spaceUid) => item.inventories?.[spaceUid],
			)
			.exhaustive();
		if (returnSpace === fromSpace) exact.push(item.location);
	}
	const candidates = exact.length > 0 ? exact : previous;
	if (candidates.length === 1) return candidates[0];
	if (candidates.length > 1) {
		const index = yield* Random.nextIntBetween(0, candidates.length, {
			halfOpen: true,
		});
		return candidates[index];
	}
	const size = yield* readBoardGeometryFx({
		runtime,
		space,
	});
	return {
		scope: "board",
		space,
		position: {
			x: Math.floor(size.width / 2),
			y: Math.floor(size.height / 2),
		},
	} satisfies BoardLocationSchema.Type;
});
