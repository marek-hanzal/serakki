import type { StudioLocalBackend } from "~studio/server/service/StudioLocalBackend";

/** The listener owner retains explicit activation and project lifetimes across the Fetch seam. */
export const handleMcpRequestFn = (request: Request, local: StudioLocalBackend) =>
	local.mcpBackend.ownership.fetchFn(request);
