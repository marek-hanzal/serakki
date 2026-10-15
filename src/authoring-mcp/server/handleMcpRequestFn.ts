import { Effect } from "effect";
import { readLocalBackendFx } from "~/application-backend/layer/LocalLayer";

/** The MCP SDK and listener owner retain their protocol authentication and project lifetimes. */
export const handleMcpRequestFn = (request: Request) => {
	const local = Effect.runSync(readLocalBackendFx);
	return local === undefined
		? new Response(null, {
				status: 404,
			})
		: local.mcpFetchFn(request);
};
