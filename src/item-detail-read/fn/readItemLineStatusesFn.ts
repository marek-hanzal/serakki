import { match, P } from "ts-pattern";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { readItemDetailQueueFx } from "~/item-detail-read/fx/readItemDetailQueueFx";

export namespace readItemLineStatusesFn {
	export interface Status {
		readonly productionUid: IdSchema.Type;
		readonly state:
			| "idle"
			| "waiting-inputs"
			| "waiting-start"
			| "running"
			| "paused"
			| "awaiting-outcome"
			| "queued";
		readonly queued: number;
		readonly jobId?: IdSchema.Type;
		readonly requestId?: IdSchema.Type;
	}
}

/** Projects work identity and availability; countdowns subscribe to ticking time separately. */
export const readItemLineStatusesFn = (
	queue: readItemDetailQueueFx.Result,
): readonly readItemLineStatusesFn.Status[] => {
	if (queue.kind === "unavailable") return [];
	const productionUids = new Set(
		[
			...queue.active,
			...queue.request,
		].map(({ productionUid }) => productionUid),
	);
	return [
		...productionUids,
	].map((productionUid) => {
		const active = queue.active.find((job) => job.productionUid === productionUid);
		const requests = queue.request.filter((request) => request.productionUid === productionUid);
		const first = requests[0];
		const state = match({
			active,
			busy: queue.active.length > 0,
			requestStatus: first?.status,
		})
			.returnType<readItemLineStatusesFn.Status["state"]>()
			.with(
				{
					active: P.nonNullable,
				},
				({ active }) => active.status,
			)
			.with(
				{
					busy: true,
				},
				() => "queued",
			)
			.with(
				{
					requestStatus: "waiting-inputs",
				},
				() => "waiting-inputs",
			)
			.with(
				{
					requestStatus: "blocked-condition",
				},
				() => "waiting-start",
			)
			.otherwise(() => "queued");
		return {
			productionUid,
			state,
			queued: requests.length,
			...(active === undefined
				? {}
				: {
						jobId: active.jobId,
					}),
			requestId: first?.requestId,
		};
	});
};
