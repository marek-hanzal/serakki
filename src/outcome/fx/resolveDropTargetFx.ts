import { Effect } from "effect";
import { match } from "ts-pattern";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import { queryFx } from "~/item-query/fx/queryFx";
import { compareItemQueryCandidatesFn } from "~/item-query/fn/compareItemQueryCandidatesFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { DropTargetSchema } from "~/outcome/schema/DropTargetSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { DropTargetReferenceError } from "~/outcome/error/DropTargetReferenceError";

/** Only the pinned population selects a target. Application rechecks this exact identity and cell. */
export const resolveDropTargetFx = Effect.fn("resolveDropTargetFx")(function* ({
	target,
	origin,
}: {
	readonly target: DropTargetSchema.Type;
	readonly origin: BoardLocationSchema.Type;
}) {
	const config = yield* GameConfigFx;
	const runtime = yield* readRuntimeFx();
	const selector = target.type === "query" ? target.query.selector : target.selector;
	const referenceError = match(selector)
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
	const first = selected
		.filter((item): item is BoardRuntimeItemSchema.Type => item.location.scope === "board")
		.toSorted((left, right) =>
			compareItemQueryCandidatesFn({
				left,
				right,
				origin: target.type === "query" ? origin : undefined,
			}),
		)[0];
	return first === undefined
		? null
		: ({
				itemId: first.id,
				itemUid: first.item.uid,
				location: first.location,
			} satisfies ResolvedOutcome.DropTarget);
});
