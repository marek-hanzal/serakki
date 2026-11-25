import assert from "node:assert/strict";
import type { z } from "zod";
import type { EnginePublicationSchema } from "~/engine-worker/schema/EnginePublicationSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";

/** Compares the watched Board's actors and Job progress against the canonical rows. */
export const checkBoardFn = (
	checkpoint: CheckpointSchema.Type,
	publication: z.infer<typeof EnginePublicationSchema>,
) => {
	assert.equal(publication.readSequence, checkpoint.sequence);
	const board = publication.view.board;
	assert.ok(board);
	assert.equal(
		board.space,
		checkpoint.state.currentSpace,
		"Published Board must follow live navigation.",
	);
	const expected = checkpoint.state.items.filter(({ location }) => location.space === board.space);
	const cells = new Map(
		expected.map(({ id, itemUid, location }) => [
			id,
			{
				itemUid,
				position: location.position,
			},
		]),
	);
	const jobs = new Map(
		checkpoint.state.jobs.map((job) => [
			job.ownerItemId,
			job,
		]),
	);
	for (const { id, itemUid, position, jobProgress } of board.actors) {
		assert.deepEqual(cells.get(id), {
			itemUid,
			position,
		});
		const job = jobs.get(id);
		assert.deepEqual(
			jobProgress,
			job && {
				remainingMs: job.remainingMs,
				durationMs: job.durationMs,
			},
		);
		cells.delete(id);
	}
	assert.equal(cells.size, 0, "Published Board lost live occupants.");
};
