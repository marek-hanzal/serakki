import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Random } from "effect";
import { isMatching, match, P } from "ts-pattern";
import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { DropDestinationSchema } from "~/outcome/schema/DropDestinationSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

/** Only one unambiguous authored destination can identify a return portal; this never predicts a roll. */
const readReceiverDestinationFn = (
	item: ItemSchema.Type,
): DropDestinationSchema.Type | undefined => {
	const receiver = item.merge?.find(({ on }) => on === "received");
	if (receiver === undefined) return undefined;
	const destinations = (receiver.dragged ?? []).flatMap(
		({ lineUid }) =>
			item.lines
				.find(({ uid }) => uid === lineUid)
				?.outcome?.flatMap((set) =>
					set.roll.flatMap((roll) =>
						roll.outcome.flatMap((outcome) =>
							match(outcome)
								.with(
									{
										type: "item",
										subject: "self",
										destination: P.nonNullable,
									},
									({ destination }) => [
										destination,
									],
								)
								.otherwise(() => []),
						),
					),
				) ?? [],
	);
	const keys = new Set(destinations.map((destination) => JSON.stringify(destination)));
	return keys.size === 1 ? destinations[0] : undefined;
};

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
		const destination = readReceiverDestinationFn(item.item);
		if (destination === undefined) continue;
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
					owner: "merge-target",
					spaceUid: P.select(),
				},
				(spaceUid) => item.inventories?.[spaceUid],
			)
			.with(
				{
					type: "inventory",
				},
				() => undefined,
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
