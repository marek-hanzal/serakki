import { Result } from "effect";

import { NoteTimestampSchema } from "~studio/project-note/schema/NoteTimestampSchema";

/** Issuing a token must advance every existing Note without exceeding the readable date range; exhaustion rejects before any change. */
export const readNextNoteTimestampFn = ({
	nowMs,
	latestUpdatedAtMs,
}: {
	readonly nowMs: number;
	readonly latestUpdatedAtMs?: number;
}): Result.Result<number, string> => {
	const timestamp =
		latestUpdatedAtMs === undefined ? nowMs : Math.max(nowMs, latestUpdatedAtMs + 1);
	return NoteTimestampSchema.safeParse(timestamp).success
		? Result.succeed(timestamp)
		: Result.fail(
				"A fresh Studio Note timestamp cannot be issued within the readable date range.",
			);
};
