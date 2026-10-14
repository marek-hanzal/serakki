import { Effect } from "effect";
import { hc, parseResponse } from "hono/client";
import type { EditorMcpApi } from "~/authoring-mcp/http/EditorMcpApi";
import type { EditorMcpRequestTransport } from "~/authoring-mcp/service/EditorMcpRequestTransport";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";

export const createHttpEditorMcpRequestTransportFx = Effect.fn(
	"createHttpEditorMcpRequestTransportFx",
)(function* (events: BackendConnection.LocalEvents) {
	const connection = yield* BackendConnection;
	const api = hc<EditorMcpApi>(`${connection.baseUrl}/editor-mcp`, {
		fetch: events.fetchFn,
	});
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
			void parseResponse(
				api.result.$post({
					json: response,
				}),
			).catch((cause) =>
				console.warn("Serakki could not report the Editor command result.", cause),
			);
		},
	} satisfies EditorMcpRequestTransport;
});
