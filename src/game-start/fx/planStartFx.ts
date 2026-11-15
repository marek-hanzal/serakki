import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { Effect } from "effect";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { StartSchema } from "~/game-start/schema/StartSchema";
import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";

/** Authored Space order owns issuance: row first, then each cell's Item and revision. */
export const planStartFx = Effect.fnUntraced(function* ({
	runtime,
	start,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly start: StartSchema.Type;
}) {
	let draft = runtime;
	const facts: EngineFact[] = [];
	const allocator = yield* RuntimeIdAllocatorFx;
	for (const spaceUid of start.initialSpaceUids) {
		const space = yield* allocator.issue;
		const applied = yield* resetSpaceRuntimeFx({
			runtime: {
				...draft,
				spaces: [
					...draft.spaces,
					{
						id: space,
						ownerId: 0,
						creatingDef: spaceUid,
						activeDef: spaceUid,
					},
				],
			},
			spaceUid,
			space,
		});
		draft = applied.runtime;
		facts.push({
			type: "space:rebuilt",
			effect: {
				type: "space-reset",
				space,
				spaceUid,
				removed: applied.removed,
			},
		});
	}
	const currentSpace = readSpaceInstanceIdFn({
		spaceUid: start.currentSpaceUid,
		spaces: draft.spaces,
	});
	if (currentSpace === undefined)
		return yield* new SpaceNotFoundError({
			spaceUid: start.currentSpaceUid,
		});
	return {
		runtime: yield* assertRuntimeFx({
			runtime: {
				...draft,
				currentSpace,
			},
		}),
		facts,
	};
});
