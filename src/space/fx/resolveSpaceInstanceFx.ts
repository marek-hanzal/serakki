import { assertItemAvailableFx } from "~/game-runtime/fx/assertItemAvailableFx";
import { Effect } from "effect";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";

export namespace resolveSpaceInstanceFx {
	export interface Props {
		readonly spaceUid: IdSchema.Type;
		readonly ownerItemId?: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}
	export interface Result {
		readonly space: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly initialization?: EngineFact.AppliedOutcome.SpaceReset;
	}
}

/** Admission initializes once in the caller's draft; a dead Inventory owner cannot create a room. */
export const resolveSpaceInstanceFx = Effect.fnUntraced(function* ({
	spaceUid,
	ownerItemId,
	runtime,
}: resolveSpaceInstanceFx.Props) {
	const config = yield* GameConfigFx;
	if (
		(ownerItemId !== undefined && spaceUid === "__proto__") ||
		!config.spaces?.some(({ uid }) => uid === spaceUid)
	)
		return yield* new SpaceNotFoundError({
			spaceUid,
		});
	const owner =
		ownerItemId === undefined ? undefined : runtime.items.find(({ id }) => id === ownerItemId);
	if (ownerItemId !== undefined && owner === undefined) return undefined;
	const space = readSpaceInstanceIdFn({
		spaceUid,
		ownerItemId,
	});
	if (Object.hasOwn(runtime.spaceUidByInstance, space))
		return {
			space,
			runtime,
		} satisfies resolveSpaceInstanceFx.Result;
	if (owner !== undefined) yield* assertItemAvailableFx(owner);
	const initialized = yield* resetSpaceRuntimeFx({
		runtime,
		space,
		spaceUid,
		creatingOwnerItemId: ownerItemId,
	});
	let draft = initialized.runtime;
	if (owner !== undefined) {
		const bound = yield* reviseRuntimeItemFx({
			item: {
				...owner,
				inventories: {
					...owner.inventories,
					[spaceUid]: space,
				},
			},
		});
		draft = {
			...draft,
			items: draft.items.map((item) => (item.id === owner.id ? bound : item)),
		};
	}
	return {
		space,
		runtime: draft,
		initialization: {
			type: "space-reset",
			space,
			spaceUid,
			removed: initialized.removed,
		},
	} satisfies resolveSpaceInstanceFx.Result;
});
