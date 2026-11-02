import { Effect, Random } from "effect";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { MoveBlockedError } from "~/item-move/error/MoveBlockedError";
import { MoveReferenceError } from "~/item-move/error/MoveReferenceError";

/** One live invocation owns one outer ticket; optional profile draws cannot shift step draws. */
export const selectMoveProfileFx = Effect.fnUntraced(function* ({
	subject,
	selectedMoveUid,
	moveUid,
}: {
	readonly subject: RuntimeItemSchema.Type;
	readonly selectedMoveUid?: string;
	readonly moveUid?: string;
}) {
	const profiles = subject.item.moves ?? [];
	let profile = profiles.find(({ uid }) => uid === (moveUid ?? selectedMoveUid));
	if (moveUid !== undefined && profile === undefined)
		return yield* new MoveReferenceError({
			itemUid: subject.item.uid,
			moveUid,
		});
	if (profiles.length === 0)
		return yield* new MoveBlockedError({
			itemId: subject.id,
			itemUid: subject.item.uid,
			reason: "no-profile",
			selection:
				moveUid === undefined && selectedMoveUid !== undefined
					? {
							previousMoveUid: selectedMoveUid,
						}
					: undefined,
		});
	const ticket = yield* Random.next;
	if (profile === undefined) {
		profile = profiles[profiles.length - 1];
		if (profiles.length > 1) {
			let remaining = yield* Random.nextBetween(
				0,
				profiles.reduce((sum, value) => sum + value.weight, 0),
			).pipe(Random.withSeed(`serakki:move-profile:v1:${ticket}`));
			for (const candidate of profiles) {
				remaining -= candidate.weight;
				if (remaining < 0) {
					profile = candidate;
					break;
				}
			}
		}
	}
	return {
		profile,
		stepSeed: `serakki:move-step:v1:${ticket}`,
		selection:
			moveUid === undefined && profile.uid !== selectedMoveUid
				? ({
						previousMoveUid: selectedMoveUid,
						selectedMoveUid: profile.uid,
					} satisfies MoveBlockedError.Selection)
				: undefined,
	};
});
