import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";

/** Durable games keep issuance and RNG history but release an unfinished pointer gesture. */
export const readSavableCheckpointFn = (
	checkpoint: CheckpointSchema.Type,
): CheckpointSchema.Type => {
	if (!checkpoint.state.items.some((item) => item.itemHoldId !== undefined)) return checkpoint;
	return {
		...checkpoint,
		state: {
			...checkpoint.state,
			items: checkpoint.state.items.map(({ itemHoldId: _hold, ...item }) => item),
		},
	};
};
