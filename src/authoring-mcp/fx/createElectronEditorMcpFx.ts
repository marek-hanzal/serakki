import { Effect } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";

import { EditorMcpCommandResultSchema } from "~/authoring-mcp/schema/EditorMcpCommandResultSchema";
import { EditorMcpCommandSchema } from "~/authoring-mcp/schema/EditorMcpCommandSchema";
import { EditorMcpConfigurationSchema } from "~/authoring-mcp/schema/EditorMcpConfigurationSchema";
import { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { EditorMcpService } from "~/authoring-mcp/service/EditorMcp";

type NativeApi = Pick<
	SerakkiElectronApi.Api["editorMcp"],
	| "readOverviewFn"
	| "configureFn"
	| "commandFn"
	| "setProjectContextFn"
	| "clearProjectContextFn"
	| "onOverviewChangedFn"
>;

/** Native lookup belongs to execution, so constructing renderer services never requires preload. */
export const createElectronEditorMcpFx = Effect.fn("createElectronEditorMcpFx")(
	(readApiFn: () => NativeApi) =>
		Effect.succeed<EditorMcpService>({
			readOverviewFx: Effect.tryPromise({
				try: async () => EditorMcpOverviewSchema.parse(await readApiFn().readOverviewFn()),
				catch: (cause) => cause,
			}),
			configureFx: (configuration) =>
				Effect.tryPromise({
					try: async () =>
						EditorMcpOverviewSchema.parse(
							await readApiFn().configureFn(
								EditorMcpConfigurationSchema.parse(configuration),
							),
						),
					catch: (cause) => cause,
				}),
			executeCommandFx: (command) =>
				Effect.tryPromise({
					try: async () =>
						EditorMcpCommandResultSchema.parse(
							await readApiFn().commandFn(EditorMcpCommandSchema.parse(command)),
						),
					catch: (cause) => cause,
				}),
			setProjectContextFx: (projectId) =>
				Effect.tryPromise({
					try: () => readApiFn().setProjectContextFn(IdSchema.parse(projectId)),
					catch: (cause) => cause,
				}),
			clearProjectContextFx: (projectId) =>
				Effect.tryPromise({
					try: () => readApiFn().clearProjectContextFn(IdSchema.parse(projectId)),
					catch: (cause) => cause,
				}),
			subscribeOverviewFx: (listenerFn) =>
				Effect.acquireRelease(
					Effect.try({
						try: () =>
							readApiFn().onOverviewChangedFn((candidate) => {
								const parsed = EditorMcpOverviewSchema.safeParse(candidate);
								if (parsed.success) listenerFn(parsed.data);
							}),
						catch: (cause) => cause,
					}),
					(unsubscribeFn) => Effect.sync(unsubscribeFn),
				).pipe(Effect.asVoid),
		}),
);
