import { Context } from "effect";
import type { BackendClient } from "~studio/application-backend/type/BackendClient";
import type { createStudioMcpRequestBridgeFx } from "~studio/authoring-mcp/fx/createStudioMcpRequestBridgeFx";
import type { createStudioMcpOwnershipFx } from "~studio/authoring-mcp/fx/createStudioMcpOwnershipFx";
export interface StudioMcpBackend {
	readonly ownership: createStudioMcpOwnershipFx.Output;
	readonly bridge: createStudioMcpRequestBridgeFx.Output;
	readonly setContextFn: (client: BackendClient, projectId: string) => void;
	readonly clearContextFn: (client: BackendClient, projectId: string) => void;
}
export const StudioMcpBackend = Context.Service<StudioMcpBackend>("StudioMcpBackend");
