import { Context, type Effect, type Scope } from "effect";

import type { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";
import type { EditorMcpCommandResultSchema } from "~/authoring-mcp/schema/EditorMcpCommandResultSchema";
import type { EditorMcpCommandSchema } from "~/authoring-mcp/schema/EditorMcpCommandSchema";
import type { EditorMcpConfigurationSchema } from "~/authoring-mcp/schema/EditorMcpConfigurationSchema";

/** Renderer MCP operations and subscriptions, independent of native transport. */
export interface EditorMcpService {
	readonly readOverviewFx: Effect.Effect<EditorMcpOverviewSchema.Type, unknown>;
	readonly configureFx: (
		configuration: EditorMcpConfigurationSchema.Type,
	) => Effect.Effect<EditorMcpOverviewSchema.Type, unknown>;
	readonly executeCommandFx: (
		command: EditorMcpCommandSchema.Type,
	) => Effect.Effect<EditorMcpCommandResultSchema.Type, unknown>;
	readonly setProjectContextFx: (projectId: string) => Effect.Effect<void, unknown>;
	readonly clearProjectContextFx: (projectId: string) => Effect.Effect<void, unknown>;
	readonly subscribeOverviewFx: (
		listenerFn: (overview: EditorMcpOverviewSchema.Type) => void,
	) => Effect.Effect<void, unknown, Scope.Scope>;
}

export class EditorMcp extends Context.Service<EditorMcp, EditorMcpService>()("EditorMcp") {}
