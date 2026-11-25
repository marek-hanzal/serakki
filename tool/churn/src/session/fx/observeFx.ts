import assert from "node:assert/strict";
import { Effect } from "effect";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { checkBoardFn } from "../fn/checkBoardFn";
import type { View } from "../type/View";

/** Verifies the mounted Board against the canonical checkpoint before consuming its publication. */
export const observeFx = (
	queryFn: (op: number, payload: unknown) => unknown,
	view: View,
	expectedReset?: boolean,
) =>
	Effect.sync(() => {
		const checkpoint = CheckpointSchema.parse(queryFn(Skb3.Query["checkpoint.save"], {}));
		const publication = view.readFn();
		checkBoardFn(checkpoint, publication);
		if (expectedReset !== undefined) assert.equal(publication.reset, expectedReset);
		if (expectedReset === false) assert.equal(publication.liveCurrentSpaceChanged, null);
		view.consumeFn(publication);
		return checkpoint;
	});
