import { Effect } from "effect";
import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";

/** Host entropy is admitted once for a fresh session, never during gameplay writes. */
export const createGameRandomStateFx = () =>
	Effect.sync(() => {
		const words = crypto.getRandomValues(new Uint32Array(4));
		if (words.every((word) => word === 0)) words[0] = 1;
		return [
			words[0],
			words[1],
			words[2],
			words[3],
		] satisfies GameRandomStateSchema.Type;
	});
