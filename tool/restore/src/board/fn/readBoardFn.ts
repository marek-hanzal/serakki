import { z } from "zod";
import { EngineReadReplySchema } from "~/engine-worker/schema/EngineReadReplySchema";
import { EngineWorkerViewSchema } from "~/engine-worker/schema/EngineWorkerViewSchema";

const BoardReplySchema = EngineReadReplySchema.extend({
	value: z.strictObject({
		kind: z.literal("ready"),
		board: EngineWorkerViewSchema.shape.board.unwrap(),
	}),
});

/** A Board's epoch belongs to the mounted view. Actors, progress and Atmosphere belong to gameplay. */
export const readBoardFn = (reply: unknown) => {
	const {
		readSequence,
		identityCursor,
		value: { board },
	} = BoardReplySchema.parse(reply);
	const { boardEpoch: _epoch, navigationNotice: _notice, ...gameplay } = board;
	return {
		readSequence,
		identityCursor,
		...gameplay,
	};
};
