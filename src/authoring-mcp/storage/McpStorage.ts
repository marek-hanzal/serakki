import type { Effect } from "effect";
import type { OAuthServerModel } from "mcp-oauth-server";

import type { EditorMcpNgrokSettingsSchema } from "~/authoring-mcp/schema/EditorMcpConfigurationSchema";

export interface McpStorage {
	readonly model: OAuthServerModel;
	readonly readNgrokFx: Effect.Effect<
		EditorMcpNgrokSettingsSchema.Type | undefined,
		unknown,
		never
	>;
	readonly writeNgrokFx: (
		configuration: EditorMcpNgrokSettingsSchema.Type,
	) => Effect.Effect<void, unknown, never>;
	readonly ensureSecretFx: Effect.Effect<string, unknown, never>;
	readonly verifySecretFx: (candidate: string) => Effect.Effect<boolean, unknown, never>;
	readonly resetFx: Effect.Effect<string, unknown, never>;
}
