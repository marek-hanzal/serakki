import { Effect } from "effect";
import { match } from "ts-pattern";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import { queryFx } from "~/item-query/fx/queryFx";
import { selectDropTargetFn } from "~/outcome/fn/selectDropTargetFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { DropTargetSchema } from "~/outcome/schema/DropTargetSchema";
import { DropTargetReferenceError } from "~/outcome/error/DropTargetReferenceError";

/** Pin Item targets in existing populations; resolve first-use Space selectors and positions during application. */
export const resolveDropTargetFx = Effect.fnUntraced(function* ({
	target,
	origin,
}: {
	readonly target: DropTargetSchema.Type;
	readonly origin: BoardLocationSchema.Type;
}) {
	if (target.type === "position") return target;
	const config = yield* GameConfigFx;
	const runtime = yield* readRuntimeFx();
	const selector = target.type === "query" ? target.query.selector : target.selector;
	const referenceError = match(selector)
		.with(
			{
				type: "any",
			},
			() => undefined,
		)
		.with(
			{
				type: "item",
			},
			({ itemUid }) =>
				config.itemById.has(itemUid)
					? undefined
					: new DropTargetReferenceError({
							reason: "missing-item",
							reference: itemUid,
						}),
		)
		.with(
			{
				type: "group",
			},
			({ group }) =>
				[
					...config.itemById.values(),
				].some((item) => item.groups?.includes(group))
					? undefined
					: new DropTargetReferenceError({
							reason: "missing-group",
							reference: group,
						}),
		)
		.exhaustive();
	if (referenceError !== undefined) return yield* referenceError;
	if (target.type === "space" && !config.spaces.some(({ uid }) => uid === target.spaceUid))
		return yield* new DropTargetReferenceError({
			reason: "missing-space",
			reference: target.spaceUid,
		});
	if (
		target.type === "space" &&
		!Object.hasOwn(
			runtime.spaceUidByInstance,
			readSpaceInstanceIdFn({
				spaceUid: target.spaceUid,
			}),
		)
	)
		return target;
	const selected = yield* match(target)
		.with(
			{
				type: "query",
			},
			({ query }) =>
				queryFx({
					origin,
					query,
					candidates: "board",
				}).pipe(
					Effect.provideService(RuntimeFx, {
						read: Effect.succeed(runtime),
					}),
				),
		)
		.with(
			{
				type: "space",
			},
			({ spaceUid, selector }) => {
				const space = readSpaceInstanceIdFn({
					spaceUid,
				});
				return Effect.succeed(
					runtime.items.filter(
						(item) =>
							item.location.scope === "board" &&
							item.location.space === space &&
							Object.hasOwn(runtime.spaceUidByInstance, space) &&
							matchesItemSelectorFn({
								item: item.item,
								selector,
							}),
					),
				);
			},
		)
		.exhaustive();
	return selectDropTargetFn({
		candidates: selected,
		origin: target.type === "query" ? origin : undefined,
	});
});
