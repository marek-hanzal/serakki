import * as NodeServices from "@effect/platform-node/NodeServices";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Effect, Semaphore } from "effect";
import { toFetchHandler } from "srvx/node";
import { createApplicationApiFx } from "~/application-backend/fx/createApplicationApiFx";
import { createBackendClientsFx } from "~/application-backend/fx/createBackendClientsFx";
import { createEditorMcpRequestBridgeFx } from "~/authoring-mcp/fx/createEditorMcpRequestBridgeFx";
import type { ServerOwnership } from "~/authoring-mcp/http/createEditorMcpOwnershipFx";
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import type { BackendClients } from "~/application-backend/service/BackendClients";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import type { EditorMcpApi } from "~/authoring-mcp/http/EditorMcpApi";
import type { ProjectApi } from "~/project-authoring/http/ProjectApi";

/** Unused capabilities fail if a request escapes its tested backend boundary. */
export const createApplicationApiTestHarnessFx = Effect.fn("createApplicationApiTestHarnessFx")(
	function* (
		ownership: ServerOwnership,
		editorProjects: EditorProjectServiceOwnership,
		provided: {
			readonly clients?: BackendClients;
			readonly localEvents?: boolean;
			readonly mcpBackend?: Partial<EditorMcpApi.Backend>;
			readonly readGameFn?: (packageId: string, clientId: string | undefined) => void;
			readonly saves?: GameSaveStorage;
			readonly projectBackend?: Partial<ProjectApi.Backend>;
			readonly releaseClientFn?: (id: string) => Promise<void>;
		} = {},
	) {
		const unusedFx = Effect.die(new Error("MCP media must not use application data services."));
		const clients = provided.clients ?? (yield* createBackendClientsFx());
		const bridge = yield* createEditorMcpRequestBridgeFx({
			clients,
			writeDiagnosticRecordFx: () => unusedFx,
		});
		const sourceTransfers = yield* Semaphore.make(1);
		const runPromiseFn = <A, E>(operation: Effect.Effect<A, E, NodeServices.NodeServices>) =>
			Effect.runPromise(operation.pipe(Effect.provide(NodeServices.layer)));
		return yield* createApplicationApiFx({
			clients,
			editorProjects,
			runPromiseFn,

			releaseClientFn: provided.releaseClientFn ?? (async () => {}),
			games: {
				listFx: unusedFx,
				readFx: (packageId, clientId) =>
					provided.readGameFn === undefined
						? unusedFx
						: Effect.sync(() => {
								provided.readGameFn?.(packageId, clientId);
								return [];
							}),
				importFx: () => unusedFx,
				removeFx: () => unusedFx,
				releaseResourcesFx: () => unusedFx,
				releaseConsumerFx: () => unusedFx,
				closeFx: unusedFx,
				readResourceFn: () => undefined,
			},
			saves: provided.saves ?? {
				readFx: () => unusedFx,
				writeFx: () => unusedFx,
				listFx: () => unusedFx,
				restoreFx: () => unusedFx,
				clearFx: () => unusedFx,
			},
			preferences: {
				appearancePreferences: {
					readAccentFx: unusedFx,
					writeAccentFx: () => unusedFx,
				},
				cheatPreferences: {
					readAvailableFx: unusedFx,
					writeAvailableFx: () => unusedFx,
				},
				soundPreferences: {
					readFx: unusedFx,
					writeFx: () => unusedFx,
				},
				launcherPreferences: {
					readLastPackageIdFx: unusedFx,
					writeLastPackageIdFx: () => unusedFx,
				},
			},
			diagnosticsBackend: {
				diagnostics: {
					writeFx: () => unusedFx,
					writeApplicationFx: () => unusedFx,
				},
				writeIncidentFx: () => unusedFx,
			},
			projectBackend: {
				ownership: editorProjects,
				diagnostics: {
					writeApplicationFx: () => unusedFx,
				},
				runPromiseFn,
				sourceTransfers,
				awaitIdleFx: unusedFx,
				importResourcesFx: () => unusedFx,
				notifyProjectChangedFn: () => {},
				publishOptimizationProgressFn: () => {},
				...provided.projectBackend,
			},
			localEditor:
				provided.localEvents === false
					? undefined
					: {
							mcpFetchFn: toFetchHandler(
								(request: IncomingMessage, response: ServerResponse) => {
									if (!ownership.handleRequestFn(request, response))
										response.writeHead(404).end();
								},
							),
							mcpBackend: {
								ownership,
								bridge,
								setContextFn: () => {},
								clearContextFn: () => {},
								...provided.mcpBackend,
							},
						},
		});
	},
);
