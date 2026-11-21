import { Context } from "effect";
import type { StudioEventSchema } from "~studio/client/schema/StudioEventSchema";
import type { BackendClient } from "~/client/type/BackendClient";
import type { createStudioMcpOwnershipFx } from "~studio/authoring-mcp/fx/createStudioMcpOwnershipFx";
export interface StudioMcpBackend {
	readonly ownership: createStudioMcpOwnershipFx.Output;
	readonly setContextFn: (
		client: BackendClient<StudioEventSchema.Type>,
		projectId: string,
	) => void;
	readonly clearContextFn: (
		client: BackendClient<StudioEventSchema.Type>,
		projectId: string,
	) => void;
}
export const StudioMcpBackend = Context.Service<StudioMcpBackend>("StudioMcpBackend");
