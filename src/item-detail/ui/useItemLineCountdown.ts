import { useContext } from "react";

import { ItemDetailProjectionContext } from "~/item-detail/context/ItemDetailProjectionContext";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";

/** Keeps countdown text attached to the displayed job through replacement and exit motion. */
export const useItemLineCountdown = (jobId?: IdSchema.Type) => {
	const detail = useContext(ItemDetailProjectionContext);
	const remainingMs =
		jobId === undefined
			? undefined
			: (detail?.lines.find((line) => line.work.jobId === jobId)?.work.remainingMs ??
				detail?.detachedJobs.find((job) => job.jobId === jobId)?.remainingMs);
	return formatDurationFn(remainingMs ?? 0, "countdown");
};
