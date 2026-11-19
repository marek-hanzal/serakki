import { studioMcpResultFn } from "~studio/authoring-mcp/serverfn/studioMcpResultFn";
import { Effect } from "effect";
import type { StudioMcpRequestTransport } from "~studio/authoring-mcp/service/StudioMcpRequestTransport";
import { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
export const createHttpStudioMcpRequestTransportFx = Effect.fn(
	"createHttpStudioMcpRequestTransportFx",
)(function* (events: BackendConnection.LocalEvents) {
	const activeIds = new Set<string>();
	return {
		onRequestFn: (listenerFn) =>
			events.subscribeFn((event) => {
				if (event.type !== "mcp-request") return;
				activeIds.add(event.request.id);
				listenerFn(event.request);
			}),
		onRequestCancelFn: (listenerFn) =>
			events.subscribeFn((event) => {
				if (event.type === "mcp-cancel") listenerFn(event.id);
				if (event.type === "disconnected") {
					for (const id of activeIds) listenerFn(id);
					activeIds.clear();
				}
			}),
		respondRequestFn: (response) => {
			activeIds.delete(response.id);
			void studioMcpResultFn({
				fetch: events.fetchFn,
				data: response,
			}).catch((cause) =>
				console.warn("Serakki could not report the Studio command result.", cause),
			);
		},
	} satisfies StudioMcpRequestTransport;
});
