import { studioCommandResultFn } from "~studio/studio-command/serverfn/studioCommandResultFn";
import { Effect } from "effect";
import type { StudioCommandTransport } from "~studio/studio-command/service/StudioCommandTransport";
import { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
export const createHttpStudioCommandTransportFx = Effect.fn("createHttpStudioCommandTransportFx")(
	function* (events: BackendConnection.LocalEvents) {
		const activeIds = new Set<string>();
		return {
			onRequestFn: (listenerFn) =>
				events.subscribeFn((event) => {
					if (event.type !== "studio-request") return;
					activeIds.add(event.request.id);
					listenerFn(event.request);
				}),
			onRequestCancelFn: (listenerFn) =>
				events.subscribeFn((event) => {
					if (event.type === "studio-cancel") listenerFn(event.id);
					if (event.type === "disconnected") {
						for (const id of activeIds) listenerFn(id);
						activeIds.clear();
					}
				}),
			respondRequestFn: (response) => {
				activeIds.delete(response.id);
				void studioCommandResultFn({
					fetch: events.fetchFn,
					data: response,
				}).catch((cause) =>
					console.warn("Serakki could not report the Studio command result.", cause),
				);
			},
		} satisfies StudioCommandTransport;
	},
);
