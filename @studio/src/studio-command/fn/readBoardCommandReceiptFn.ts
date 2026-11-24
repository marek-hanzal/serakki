import { isMatching, P } from "ts-pattern";
import type { BoardCommandBatchResultSchema } from "~studio/studio-command/schema/BoardCommandBatchResultSchema";

/** The compact JSON receipt shared by MCP `board_command` and `serakki-cli studio play`; `images` lists screenshot IDs in capture order. */
export const readBoardCommandReceiptFn = (result: BoardCommandBatchResultSchema.Type) => {
	const failure = isMatching(
		{
			failure: P._,
		},
		result,
	)
		? result.failure
		: undefined;
	return {
		status: result.status,
		executionStatus: failure?.executionStatus ?? result.status,
		...(failure === undefined
			? {}
			: {
					failure,
				}),
		steps: result.steps,
		...(result.screenshots.length === 0
			? {}
			: {
					images: result.screenshots.map(({ id }) => id),
				}),
	};
};
