import { Effect } from "effect";
import { NonExhaustiveError } from "ts-pattern";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import type { DropTargetSchema } from "~/outcome/schema/DropTargetSchema";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { resolveSpaceDropOriginFx } from "~/item-placement/fx/resolveSpaceDropOriginFx";
import { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import type { EngineFact } from "~/game-event/type/EngineFact";

/** Destination admission is placement-only and never rewrites the Condition origin or navigation. */
export const resolveDropPlacementFx = Effect.fnUntraced(function* ({
	destination,
	origin,
	placement,
	runtime,
}: {
	readonly destination?: ResolvedOutcome.DropDestination | DropTargetSchema.Type;
	readonly placement: "drop" | "random";
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	if (destination === undefined)
		return {
			runtime,
			origin,
			facts: [],
		};
	// Parent binds the captured physical room to live ownership, never to the placement anchor.
	if (destination.type === "parent") {
		const ownerId = runtime.spaces.find((row) => row.id === destination.originSpace)?.ownerId;
		const owner = runtime.items.find((item) => item.id === ownerId);
		if (owner === undefined)
			return yield* new DropDestinationUnavailableError({
				reason: "missing-owner",
			});
		return {
			runtime,
			origin: owner.location,
			facts: [],
		};
	}
	const resolved = yield* (() => {
		switch (destination.type) {
			case "previous": {
				const { space } = destination;
				return space === undefined
					? Effect.fail(
							new DropDestinationUnavailableError({
								reason: "missing-previous",
							}),
						)
					: Effect.succeed({
							runtime,
							space,
							initialization: undefined,
						});
			}
			case "space":
			case "position": {
				const { spaceUid } = destination;
				return resolveSpaceInstanceFx({
					runtime,
					spaceUid,
				});
			}
			case "inventory": {
				const { spaceUid, ownerItemId } = destination;
				return Effect.gen(function* () {
					if (!runtime.items.some(({ id }) => id === ownerItemId))
						return yield* new DropDestinationUnavailableError({
							reason: "missing-owner",
						});
					return yield* resolveSpaceInstanceFx({
						runtime,
						spaceUid,
						ownerItemId,
					});
				});
			}
			default:
				throw new NonExhaustiveError(destination satisfies never);
		}
	})();
	if (resolved === undefined)
		return yield* new DropDestinationUnavailableError({
			reason: "missing-owner",
		});
	let placementOrigin: BoardLocationSchema.Type;
	if (placement === "random") {
		placementOrigin = {
			...origin,
			space: resolved.space,
		};
	} else if (destination.type === "position") {
		placementOrigin = {
			space: resolved.space,
			position: {
				x: destination.x,
				y: destination.y,
			},
		};
	} else {
		placementOrigin = yield* resolveSpaceDropOriginFx({
			space: resolved.space,
			runtime: resolved.runtime,
		});
	}
	return {
		runtime: resolved.runtime,
		origin: placementOrigin,
		facts:
			resolved.initialization === undefined
				? []
				: [
						{
							type: "space:rebuilt",
							effect: resolved.initialization,
						} satisfies EngineFact,
					],
	};
});
