import { Effect, Option } from "effect";
import { match, P } from "ts-pattern";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { isSameGridLocationFn } from "~/item-location/fn/isSameGridLocationFn";
import { readGridLocationClaimAtFn } from "~/item-location/fn/readGridLocationClaimAtFn";
import { readGridLocationClaimsFn } from "~/item-location/fn/readGridLocationClaimsFn";
import { readInteractionRuleFn } from "~/item-apply-receive/fn/readInteractionRuleFn";
import type { DropItemCommand } from "~/item-interaction/type/DropItemCommand";
import { DropItemIgnoredReason } from "~/item-interaction/constant/DropItemIgnoredReason";
import { DropItemRejectedReason } from "~/item-interaction/constant/DropItemRejectedReason";

export namespace readDropItemPlanFx {
	export type Result =
		| {
				readonly kind: "move";
				readonly source: BoardRuntimeItemSchema.Type;
				readonly location: BoardLocationSchema.Type;
		  }
		| {
				readonly kind: "swap" | "interaction";
				readonly source: BoardRuntimeItemSchema.Type;
				readonly target: BoardRuntimeItemSchema.Type;
		  }
		| {
				readonly kind: "ignored";
				readonly reason: DropItemIgnoredReason;
		  }
		| {
				readonly kind: "reject";
				readonly reason: DropItemRejectedReason;
		  };
}
const rejectedFn = (reason: DropItemRejectedReason) => ({
	kind: "reject" as const,
	reason,
});

/** Resolves exact participants and current drop policy from one caller-owned immutable snapshot. */
export const readDropItemPlanFx = Effect.fn("readDropItemPlanFx")(function* ({
	command,
	runtime,
}: {
	readonly command: DropItemCommand;
	readonly runtime: RuntimeSchema.Type;
}) {
	const { source: reference, target } = command;
	if (target.kind === "unsupported") return rejectedFn(DropItemRejectedReason.UnsupportedTarget);
	const sameLocation = isSameGridLocationFn({
		left: reference.location,
		right: target.location,
	});
	// A strict tool's same-cell request is the existing non-mutating no-op; player intent must still name its owner.
	if (command.kind === "exact" && sameLocation)
		return {
			kind: "ignored",
			reason: DropItemIgnoredReason.SameLocation,
		} satisfies readDropItemPlanFx.Result;
	const runtimeSource = runtime.items.find((item) => item.id === reference.itemId);
	if (
		runtimeSource === undefined ||
		!match(command)
			.with(
				{
					kind: "exact",
				},
				({ source }) => runtimeSource.revision === source.revision,
			)
			.with(
				{
					kind: "semantic",
				},
				({ source }) => runtimeSource.item.uid === source.itemUid,
			)
			.exhaustive()
	)
		return rejectedFn(DropItemRejectedReason.StaleSource);
	const source = Option.getOrUndefined(narrowBoardRuntimeItemFn(runtimeSource));
	if (source === undefined) return rejectedFn(DropItemRejectedReason.InvalidSource);
	if (
		!isSameGridLocationFn({
			left: source.location,
			right: reference.location,
		}) ||
		(command.kind === "semantic" && source.location.space !== runtime.currentSpace)
	)
		return rejectedFn(DropItemRejectedReason.StaleSource);
	if (sameLocation)
		return {
			kind: "ignored",
			reason: DropItemIgnoredReason.SameLocation,
		} satisfies readDropItemPlanFx.Result;
	if (target.occupant === null) {
		if (source.location.space !== target.location.space)
			return rejectedFn(DropItemRejectedReason.InvalidTarget);
		const claim = readGridLocationClaimAtFn({
			claims: readGridLocationClaimsFn({
				runtime,
			}).filter((candidate) => candidate.itemId !== source.id),
			location: target.location,
		});
		if (claim !== undefined) return rejectedFn(DropItemRejectedReason.Occupied);
		const geometry = yield* readBoardGeometryFx({
			runtime,
			space: target.location.space,
		});
		if (
			!isSpaceCellFn({
				geometry,
				position: target.location.position,
			})
		)
			return rejectedFn(DropItemRejectedReason.InvalidTarget);
		return {
			kind: "move",
			source,
			location: target.location,
		} satisfies readDropItemPlanFx.Result;
	}
	const occupant = target.occupant;
	const runtimeTarget = runtime.items.find((item) => item.id === occupant.itemId);
	if (
		runtimeTarget === undefined ||
		!match(command)
			.with(
				{
					kind: "exact",
					target: {
						kind: "slot",
						occupant: P.nonNullable,
					},
				},
				({ target }) => runtimeTarget.revision === target.occupant.revision,
			)
			.with(
				{
					kind: "semantic",
					target: {
						kind: "slot",
						occupant: P.nonNullable,
					},
				},
				({ target }) => runtimeTarget.item.uid === target.occupant.itemUid,
			)
			.otherwise(() => false)
	)
		return rejectedFn(DropItemRejectedReason.StaleTarget);
	const targetItem = Option.getOrUndefined(narrowBoardRuntimeItemFn(runtimeTarget));
	if (targetItem === undefined) return rejectedFn(DropItemRejectedReason.InvalidTarget);
	if (
		!isSameGridLocationFn({
			left: targetItem.location,
			right: target.location,
		})
	)
		return rejectedFn(DropItemRejectedReason.StaleTarget);
	if (source.location.space !== targetItem.location.space)
		return rejectedFn(DropItemRejectedReason.InvalidTarget);
	return {
		kind:
			readInteractionRuleFn({
				source: source.item,
				target: targetItem.item,
			}) === undefined
				? "swap"
				: "interaction",
		source,
		target: targetItem,
	} satisfies readDropItemPlanFx.Result;
});
