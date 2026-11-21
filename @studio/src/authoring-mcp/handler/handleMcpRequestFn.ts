import { Effect } from "effect";
import { readStudioLocalBackendFx } from "~studio/server/fx/readStudioLocalBackendFx";

/** The listener owner retains explicit activation and project lifetimes across the Fetch seam. */
export const handleMcpRequestFn = (request: Request) => {
	const local = Effect.runSync(readStudioLocalBackendFx);
	return local === undefined
		? new Response(null, {
				status: 404,
			})
		: local.mcpBackend.ownership.fetchFn(request);
};
