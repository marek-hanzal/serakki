import { Effect } from "effect";
import { NonExhaustiveError } from "ts-pattern";
import type { resolveOutcomeTableFx } from "./resolveOutcomeTableFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { applyOutcomeFx } from "./applyOutcomeFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { ReplacementCounterSource } from "~/outcome/type/ReplacementCounterSource";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { applyCounterChangesFx } from "~/counter/fx/applyCounterChangesFx";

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
	let replacement: ReplacementCounterSource | undefined;
	const effects: EngineFact.AppliedOutcome[] = [];
	let remainingMoves = 128;
	// Only living, unheld Move subjects consume this plan-local allowance.
	const admitMoveFx = Effect.sync(() => {
		if (remainingMoves === 0) return false;
		remainingMoves -= 1;
		return true;
	});

	for (let cursor = 0; cursor < table.outcome.length; ) {
		if (!Object.hasOwn(draft.spaceUidByInstance, table.origin.space)) break;
		const outcome = table.outcome[cursor++];
		let result: applyOutcomeFx.Result;
		if (outcome.type === "counter") {
			if (!Object.hasOwn(draft.spaceUidByInstance, table.placementOrigin.space)) continue;
			const counters: ResolvedOutcome.Counter[] = [
				outcome,
			];
			while (cursor < table.outcome.length) {
				const next = table.outcome[cursor];
				if (next.type !== "counter") break;
				counters.push(next);
				cursor++;
			}
			result = yield* applyCounterChangesFx({
				outcome: counters,
				runtime: draft,
			}).pipe(
				Effect.map(
					({ runtime, effects }) =>
						({
							type: "success",
							runtime,
							effects,
						}) satisfies applyOutcomeFx.Result,
				),
				Effect.catchTag("ItemHeldError", (error) =>
					Effect.succeed({
						type: "block",
						error,
					} satisfies applyOutcomeFx.Result),
				),
			);
		} else {
			result = yield* applyOutcomeFx({
				outcome,
				origin: table.placementOrigin,
				runtime: draft,
				admitMoveFx,
				replacement,
			});
		}
		switch (result.type) {
			case "block":
				return result;
			case "success":
				break;
			default:
				throw new NonExhaustiveError(result satisfies never);
		}

		draft = result.runtime;
		replacement = result.replacement ?? replacement;
		for (const effect of result.effects) effects.push(effect);
	}
	return {
		type: "success",
		runtime: draft,
		effects,
	} satisfies applyOutcomeFx.Result;
});
