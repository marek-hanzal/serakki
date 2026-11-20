import { useContext } from "react";

import { ItemDetailProjectionContext } from "~/item-detail/context/ItemDetailProjectionContext";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { formatDurationFn } from "~/primitive/fn/formatDurationFn";

/** Keeps countdown text attached to the displayed job through replacement and exit motion. */
export const useItemLineCountdown = (jobId?: RuntimeIdSchema.Type) => {
	const detail = useContext(ItemDetailProjectionContext);
	const remainingMs =
		jobId === undefined
			? undefined
			: detail?.lines.find((line) => line.work.jobId === jobId)?.work.remainingMs;
	return formatDurationFn(remainingMs ?? 0, "countdown");
};
