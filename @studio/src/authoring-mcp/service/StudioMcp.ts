import { Context, type Effect } from "effect";

/** Renderer project context for the always-on MCP listener, independent of native transport. */
export namespace StudioMcp {
	export interface Service {
		readonly setProjectContextFx: (projectId: string) => Effect.Effect<void, unknown>;
		readonly clearProjectContextFx: (projectId: string) => Effect.Effect<void, unknown>;
	}
}

export class StudioMcp extends Context.Service<StudioMcp, StudioMcp.Service>()("StudioMcp") {}
