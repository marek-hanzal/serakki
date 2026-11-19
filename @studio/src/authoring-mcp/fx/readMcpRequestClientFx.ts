import { BackendRequest } from "~studio/application-backend/service/BackendRequest";
import { StudioMcpBackend } from "~studio/authoring-mcp/service/StudioMcpBackend";
import { Effect } from "effect";

/** The current event owner is the only caller allowed to change MCP context or settle renderer replies. */
export const readMcpRequestClientFx = Effect.gen(function* () {
	const backendRequest = yield* BackendRequest;
	const client = backendRequest.client;
	if (client === undefined)
		return yield* Effect.fail(new Error("The local event channel is disconnected."));
	return {
		backendRequest,
		client,
		mcpBackend: yield* StudioMcpBackend,
	};
});
