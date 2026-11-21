import { Effect } from "effect";
import { readLocalBackendFx } from "~studio/application-backend/fx/readLocalBackendFx";

/** The listener owner retains explicit activation and project lifetimes across the Fetch seam. */
export const handleMcpRequestFn = (request: Request) => {
	const local = Effect.runSync(readLocalBackendFx);
	return local === undefined
		? new Response(null, {
				status: 404,
			})
		: local.mcpBackend.ownership.fetchFn(request);
};
