import { Effect } from "effect";
import { assertItemAvailableFx } from "~/game-runtime/fx/assertItemAvailableFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";

export namespace resolveSpaceInstanceFx {
	export interface Props {
		readonly spaceUid: IdSchema.Type;
		readonly ownerItemId?: RuntimeIdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}
	export interface Result {
		readonly space: RuntimeIdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly initialization?: EngineFact.AppliedOutcome.SpaceReset;
	}
}

/** Row first, then authored contents, then owned-room acknowledgement; existing pairs issue nothing. */
export const resolveSpaceInstanceFx = Effect.fnUntraced(function* ({
	spaceUid,
	ownerItemId,
	runtime,
}: resolveSpaceInstanceFx.Props) {
	const config = yield* GameConfigFx;
	if (!config.spaces.some(({ uid }) => uid === spaceUid))
		return yield* new SpaceNotFoundError({
			spaceUid,
		});
	const owner =
		ownerItemId === undefined ? undefined : runtime.items.find(({ id }) => id === ownerItemId);
	if (ownerItemId !== undefined && owner === undefined) return undefined;
	const existing = readSpaceInstanceIdFn({
		spaceUid,
		ownerItemId,
		spaces: runtime.spaces,
	});
	if (existing !== undefined)
		return {
			space: existing,
			runtime,
		} satisfies resolveSpaceInstanceFx.Result;
	if (owner !== undefined) yield* assertItemAvailableFx(owner);
	const space = yield* (yield* RuntimeIdAllocatorFx).issue;
	const initialized = yield* resetSpaceRuntimeFx({
		runtime: {
			...runtime,
			spaces: [
				...runtime.spaces,
				{
					id: space,
					ownerId: ownerItemId ?? 0,
					creatingDef: spaceUid,
					activeDef: spaceUid,
				},
			],
		},
		space,
		spaceUid,
	});
	let draft = initialized.runtime;
	if (owner !== undefined) {
		const acknowledged = yield* reviseRuntimeItemFx({
			item: owner,
		});
		draft = {
			...draft,
			items: draft.items.map((item) => (item.id === owner.id ? acknowledged : item)),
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
