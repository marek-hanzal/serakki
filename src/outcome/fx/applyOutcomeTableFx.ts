import { Effect } from "effect";
import { NonExhaustiveError } from "ts-pattern";
import type { resolveOutcomeTableFx } from "./resolveOutcomeTableFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { applyOutcomeFx } from "./applyOutcomeFx";
import type { EngineFact } from "~/game-event/type/EngineFact";

export namespace applyOutcomeTableFx {
	export interface Props {
		readonly outcome: resolveOutcomeTableFx.Result;
		readonly runtime: RuntimeSchema.Type;
	}
}

/** Applies resolved leaves in order within the caller's unpublished attempt. */
export const applyOutcomeTableFx = Effect.fnUntraced(function* ({
	outcome: table,
	runtime,
}: applyOutcomeTableFx.Props) {
	let draft = runtime;
	const effects: EngineFact.AppliedOutcome[] = [];
	let remainingMoves = 128;
	// Only living, unheld Move subjects consume this plan-local allowance.
	const admitMoveFx = Effect.sync(() => {
		if (remainingMoves === 0) return false;
		remainingMoves -= 1;
		return true;
	});

	let type: "success" | "noop" = "noop";
	for (const outcome of table.outcome) {
		if (!Object.hasOwn(draft.spaceUidByInstance, table.origin.space)) break;
		const result = yield* applyOutcomeFx({
			outcome,
			origin: table.placementOrigin,
			runtime: draft,
			admitMoveFx,
		});
		switch (result.type) {
			case "block":
				return result;
			case "success":
				type = "success";
				break;
			case "noop":
				break;
			default:
				throw new NonExhaustiveError(result satisfies never);
		}

		draft = result.runtime;
		effects.push(...result.effects);
	}
	return {
		type,
		runtime: draft,
		effects,
	} satisfies applyOutcomeFx.Result;
});
