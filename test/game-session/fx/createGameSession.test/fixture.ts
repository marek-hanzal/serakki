import { Effect } from "effect";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";

import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";

export const waitFor = async (assertion: () => boolean, timeoutMs = 1_000) => {
	const startedAt = performance.now();
	while (!assertion()) {
		if (performance.now() - startedAt > timeoutMs) {
			throw new Error("Timed out while waiting for the game session.");
		}
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
};

/** Synthetic delivery receipt: real actor/Line and issued Job token, without claiming paid Job settlement. */
export const emitCompletedEventFx = (ownerItemId: RuntimeIdSchema.Type) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const owner = runtime.items.find(({ id }) => id === ownerItemId);
			const line = owner?.item.production?.lines[0];
			if (owner === undefined || line === undefined)
				throw new Error("Expected a live producer for the synthetic completion receipt");
			const jobId = yield* (yield* RuntimeIdAllocatorFx).issue;
			return [
				jobId,
				runtime,
				[
					{
						type: GameEventEnumSchema.enum.JobCompleted,
						space: owner.location.space,
						itemUid: owner.item.uid,
						jobId,
						ownerItemId: owner.id,
						productionUid: line.uid,
					},
				],
			] as const;
		}),
	);
