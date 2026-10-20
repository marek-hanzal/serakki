import { useCallback } from "react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { useRuntimeSelector } from "~/game-presentation/ui/useRuntimeSelector";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";

/** Keeps the displayed countdown pinned to its exact job through replacement and exit motion. */
export const useItemLineCountdown = (jobId?: IdSchema.Type) => {
	const game = useGameEngine();
	const selectorFn = useCallback(
		(runtime: RuntimeSchema.Type) => {
			const job = runtime.jobs.find((job) => job.id === jobId);
			return formatDurationFn(job?.remainingMs ?? 0, "countdown");
		},
		[
			jobId,
		],
	);
	return useRuntimeSelector(game, selectorFn);
};
