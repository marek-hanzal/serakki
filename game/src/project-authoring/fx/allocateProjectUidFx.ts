import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Current occupied identities are caller-owned; no issued/deleted history or gameplay RNG is consulted. */
export const allocateProjectUidFx = (occupied: ReadonlySet<IdSchema.Type>) =>
	Effect.sync((): IdSchema.Type => {
		const word = new Uint32Array(1);
		do {
			crypto.getRandomValues(word);
		} while (word[0] === 0 || occupied.has(word[0]));
		return word[0];
	});
