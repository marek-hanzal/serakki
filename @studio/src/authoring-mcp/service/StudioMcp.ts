import { Context, type Effect, type Scope } from "effect";

import type { StudioMcpOverviewSchema } from "~studio/authoring-mcp/schema/StudioMcpOverviewSchema";
import type { StudioMcpCommandResultSchema } from "~studio/authoring-mcp/schema/StudioMcpCommandResultSchema";
import type { StudioMcpCommandSchema } from "~studio/authoring-mcp/schema/StudioMcpCommandSchema";

/** Renderer MCP operations and subscriptions, independent of native transport. */
export namespace StudioMcp {
	export interface Service {
		readonly readOverviewFx: Effect.Effect<StudioMcpOverviewSchema.Type, unknown>;
		readonly executeCommandFx: (
			command: StudioMcpCommandSchema.Type,
		) => Effect.Effect<StudioMcpCommandResultSchema.Type, unknown>;
		readonly setProjectContextFx: (projectId: string) => Effect.Effect<void, unknown>;
		readonly clearProjectContextFx: (projectId: string) => Effect.Effect<void, unknown>;
		readonly subscribeOverviewFx: (
			listenerFn: (overview: StudioMcpOverviewSchema.Type) => void,
		) => Effect.Effect<void, unknown, Scope.Scope>;
	}
}

export class StudioMcp extends Context.Service<StudioMcp, StudioMcp.Service>()("StudioMcp") {}
