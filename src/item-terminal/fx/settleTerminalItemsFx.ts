import { Effect } from "effect";
import { attemptTerminalItemFx } from "~/item-terminal/fx/attemptTerminalItemFx";
import { readItemTerminalStateFn } from "~/item-terminal/fn/readItemTerminalStateFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Settles zero-unit and exhausted-lifetime identities after accepted work's completion pass. */
export const settleTerminalItemsFx = Effect.fn("settleTerminalItemsFx")(function* (
	runtime: RuntimeSchema.Type,
) {
	let draft = runtime;
	const facts: EngineFact[] = [];
	const claimedSourceItemIds = new Set<IdSchema.Type>();
	const ids = runtime.items
		.filter(
			(item) =>
				item.location.scope !== "stack" && readItemTerminalStateFn(item) !== undefined,
		)
		.map((item) => item.id)
		.sort();
	for (const itemId of ids) {
		const item = draft.items.find((candidate) => candidate.id === itemId);
		if (item === undefined) continue;
		if (item.location.scope === "terminal" || item.location.scope === "stack") continue;
		if (readItemTerminalStateFn(item) === undefined) continue;
		const attempt = yield* attemptTerminalItemFx({
			itemId,
			runtime: draft,
			excludedSourceItemIds: claimedSourceItemIds,
		});
		if (attempt.type === "blocked") continue;
		draft = attempt.runtime;
		facts.push(...attempt.facts);
		for (const sourceItemId of attempt.claimedSourceItemIds)
			claimedSourceItemIds.add(sourceItemId);
	}
	return {
		runtime: draft,
		facts,
	};
});
