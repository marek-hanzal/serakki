import { Effect } from "effect";
import { match, P } from "ts-pattern";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { resolveSpaceDropOriginFx } from "~/item-placement/fx/resolveSpaceDropOriginFx";
import { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import type { EngineFact } from "~/game-event/type/EngineFact";

/** Destination admission is placement-only and never rewrites the Condition origin or navigation. */
export const resolveDropPlacementFx = Effect.fn("resolveDropPlacementFx")(function* ({
	destination,
	origin,
	position,
	placement,
	runtime,
}: {
	readonly destination?: ResolvedOutcome.DropDestination;
	readonly placement: "drop" | "random";
	readonly origin: BoardLocationSchema.Type;
	readonly position?: BoardLocationSchema.Type["position"];
	readonly runtime: RuntimeSchema.Type;
}) {
	if (destination === undefined)
		return {
			runtime,
			origin,
			facts: [],
		};
	const resolved = yield* match(destination)
		.with(
			{
				type: "previous",
			},
			({ space }) =>
				space === undefined
					? Effect.fail(
							new DropDestinationUnavailableError({
								reason: "missing-previous",
							}),
						)
					: Effect.succeed({
							runtime,
							space,
							initialization: undefined,
						}),
		)
		.with(
			{
				type: "space",
			},
			({ spaceUid }) =>
				resolveSpaceInstanceFx({
					runtime,
					spaceUid,
				}),
		)
		.with(
			{
				type: "inventory",
			},
			({ spaceUid, ownerItemId }) =>
				Effect.gen(function* () {
					if (!runtime.items.some(({ id }) => id === ownerItemId))
						return yield* new DropDestinationUnavailableError({
							reason: "missing-owner",
							ownerItemId,
						});
					return yield* resolveSpaceInstanceFx({
						runtime,
						spaceUid,
						ownerItemId,
					});
				}),
		)
		.exhaustive();
	if (resolved === undefined)
		return yield* new DropDestinationUnavailableError({
			reason: "missing-owner",
		});
	const placementOrigin = yield* match({
		placement,
		position,
	})
		.with(
			{
				placement: "random",
			},
			() =>
				Effect.succeed({
					...origin,
					space: resolved.space,
				}),
		)
		.with(
			{
				position: P.nonNullable,
			},
			({ position }) =>
				Effect.succeed({
					scope: "board" as const,
					space: resolved.space,
					position,
				}),
		)
		.otherwise(() =>
			resolveSpaceDropOriginFx({
				fromSpace: origin.space,
				space: resolved.space,
				runtime: resolved.runtime,
			}),
		);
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
