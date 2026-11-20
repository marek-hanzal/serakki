import { Effect } from "effect";
import type { TestRendererApi } from "~test/support/type/TestRendererApi";

import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import type { StudioMcp } from "~studio/authoring-mcp/service/StudioMcp";

type NativeApi = Pick<
	TestRendererApi.Api["studioMcp"],
	"setProjectContextFn" | "clearProjectContextFn"
>;

/** Native lookup belongs to execution, so constructing renderer services never requires preload. */
export const createTestStudioMcpFx = Effect.fn("createTestStudioMcpFx")(
	(readApiFn: () => NativeApi) =>
		Effect.succeed<StudioMcp.Service>({
			setProjectContextFx: (projectId) =>
				Effect.tryPromise({
					try: () => readApiFn().setProjectContextFn(OpaqueIdSchema.parse(projectId)),
					catch: (cause) => cause,
				}),
			clearProjectContextFx: (projectId) =>
				Effect.tryPromise({
					try: () => readApiFn().clearProjectContextFn(OpaqueIdSchema.parse(projectId)),
					catch: (cause) => cause,
				}),
		}),
);
