import { editorMcpResultFn } from "~/authoring-mcp/serverfn/EditorMcpServerFns";
import { Effect } from "effect";
import type { EditorMcpRequestTransport } from "~/authoring-mcp/service/EditorMcpRequestTransport";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
export const createHttpEditorMcpRequestTransportFx = Effect.fn(
	"createHttpEditorMcpRequestTransportFx",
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
			void editorMcpResultFn({
				fetch: events.fetchFn,
				data: response,
			}).catch((cause) =>
				console.warn("Serakki could not report the Editor command result.", cause),
			);
		},
	} satisfies EditorMcpRequestTransport;
});
