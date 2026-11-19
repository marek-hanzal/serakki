import { Effect } from "effect";
import type { TestRendererApi } from "~test/support/type/TestRendererApi";

import { StudioMcpCommandResultSchema } from "~studio/authoring-mcp/schema/StudioMcpCommandResultSchema";
import { StudioMcpCommandSchema } from "~studio/authoring-mcp/schema/StudioMcpCommandSchema";
import { StudioMcpOverviewSchema } from "~studio/authoring-mcp/schema/StudioMcpOverviewSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import type { StudioMcp } from "~studio/authoring-mcp/service/StudioMcp";

type NativeApi = Pick<
	TestRendererApi.Api["studioMcp"],
	| "readOverviewFn"
	| "commandFn"
	| "setProjectContextFn"
	| "clearProjectContextFn"
	| "onOverviewChangedFn"
>;

/** Native lookup belongs to execution, so constructing renderer services never requires preload. */
export const createTestStudioMcpFx = Effect.fn("createTestStudioMcpFx")(
	(readApiFn: () => NativeApi) =>
		Effect.succeed<StudioMcp.Service>({
			readOverviewFx: Effect.tryPromise({
				try: async () => StudioMcpOverviewSchema.parse(await readApiFn().readOverviewFn()),
				catch: (cause) => cause,
			}),
			executeCommandFx: (command) =>
				Effect.tryPromise({
					try: async () =>
						StudioMcpCommandResultSchema.parse(
							await readApiFn().commandFn(StudioMcpCommandSchema.parse(command)),
						),
					catch: (cause) => cause,
				}),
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
			subscribeOverviewFx: (listenerFn) =>
				Effect.acquireRelease(
					Effect.try({
						try: () =>
							readApiFn().onOverviewChangedFn((candidate) => {
								const parsed = StudioMcpOverviewSchema.safeParse(candidate);
								if (parsed.success) listenerFn(parsed.data);
							}),
						catch: (cause) => cause,
					}),
					(unsubscribeFn) => Effect.sync(unsubscribeFn),
				).pipe(Effect.asVoid),
		}),
);
