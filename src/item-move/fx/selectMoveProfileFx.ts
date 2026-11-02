import { Effect, Random } from "effect";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { MoveSchema } from "~/item-move/schema/MoveSchema";
import { MoveBlockedError } from "~/item-move/error/MoveBlockedError";
import { MoveReferenceError } from "~/item-move/error/MoveReferenceError";

/** One live invocation owns one outer ticket; optional profile draws cannot shift step draws. */
export const selectMoveProfileFx = Effect.fn("selectMoveProfileFx")(function* ({
	subject,
	origin,
	contextRuntime,
	selectedMoveUid,
	moveUid,
}: {
	readonly subject: RuntimeItemSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly contextRuntime: RuntimeSchema.Type;
	readonly selectedMoveUid?: string;
	readonly moveUid?: string;
}) {
	const runtime = yield* readRuntimeFx();
	const profiles = subject.item.moves ?? [];
	const requested = profiles.find(({ uid }) => uid === (moveUid ?? selectedMoveUid));
	if (moveUid !== undefined && requested === undefined)
		return yield* new MoveReferenceError({
			itemUid: subject.item.uid,
			moveUid,
		});
	const activeFx = (profile: MoveSchema.Type) =>
		evaluateConditionGateFx({
			definitions: subject.item,
			subject,
			subjectItemId: subject.id,
			origin,
			runtime,
			contextRuntime,
			allow: profile.enable,
			veto: profile.disable,
		}).pipe(Effect.map(({ active }) => active));
	let profile = requested !== undefined && (yield* activeFx(requested)) ? requested : undefined;
	const eligible: MoveSchema.Type[] = [];
	if (profile === undefined && moveUid === undefined)
		for (const candidate of profiles)
			if (candidate !== requested && (yield* activeFx(candidate))) eligible.push(candidate);
	if (profile === undefined && eligible.length === 0)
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
		profile = eligible[eligible.length - 1];
		if (eligible.length > 1) {
			let remaining = yield* Random.nextBetween(
				0,
				eligible.reduce((sum, value) => sum + value.weight, 0),
			).pipe(Random.withSeed(`serakki:move-profile:v1:${ticket}`));
			for (const candidate of eligible) {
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
