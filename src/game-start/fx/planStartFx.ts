import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { Effect } from "effect";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { StartSchema } from "~/game-start/schema/StartSchema";

/** Uses the same destructive definition operation as later gameplay, then validates one complete start. */
export const planStartFx = Effect.fn("planStartFx")(function* ({
	runtime,
	start,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly start: StartSchema.Type;
}) {
	let draft = {
		...runtime,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: start.currentSpaceUid,
		}),
	};
	const facts: EngineFact[] = [];
	for (const spaceUid of start.initialSpaceUids) {
		const applied = yield* resetSpaceRuntimeFx({
			runtime: draft,
			spaceUid,
			space: readSpaceInstanceIdFn({
				spaceUid,
			}),
		});
		draft = applied.runtime;
		facts.push({
			type: "space:rebuilt",
			effect: {
				type: "space-reset",
				space: readSpaceInstanceIdFn({
					spaceUid,
				}),
				spaceUid,
				removed: applied.removed,
			},
		});
	}
	return {
		runtime: yield* assertRuntimeFx({
			runtime: draft,
		}),
		facts,
	};
});
