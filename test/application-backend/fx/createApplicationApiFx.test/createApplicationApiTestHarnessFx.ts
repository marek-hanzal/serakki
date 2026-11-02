import * as NodeServices from "@effect/platform-node/NodeServices";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Effect, Semaphore } from "effect";
import { toFetchHandler } from "srvx/node";
import { createLocalBackendFx } from "~/application-backend/fx/createLocalBackendFx";
import { createLocalTestApiFn } from "~test/application-backend/serverfn/createLocalTestApiFn";
import { createBackendClientsFx } from "~/application-backend/fx/createBackendClientsFx";
import { createStudioMcpRequestBridgeFx } from "~/authoring-mcp/fx/createStudioMcpRequestBridgeFx";
import type { createStudioMcpOwnershipFx } from "~/authoring-mcp/fx/createStudioMcpOwnershipFx";
import type { StudioProjectServiceOwnership } from "~/project-authoring/service/StudioProjectServiceOwnership";
import type { BackendClients } from "~/application-backend/service/BackendClients";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import type { StudioMcpBackend } from "~/authoring-mcp/service/StudioMcpBackend";
import type { ProjectBackend } from "~/project-authoring/service/ProjectBackend";

/** Unused capabilities fail if a request escapes its tested backend boundary. */
export const createApplicationApiTestHarnessFx = Effect.fn("createApplicationApiTestHarnessFx")(
	function* (
		ownership: createStudioMcpOwnershipFx.Output,
		studioProjects: StudioProjectServiceOwnership,
		provided: {
			readonly clients?: BackendClients;
			readonly localEvents?: boolean;
			readonly mcpBackend?: Partial<StudioMcpBackend>;
			readonly readGameFn?: (packageId: string, clientId: string | undefined) => void;
			readonly saves?: GameSaveStorage;
			readonly projectBackend?: Partial<ProjectBackend>;
			readonly releaseClientFn?: (id: string) => Promise<void>;
		} = {},
	) {
		const unusedFx = Effect.die(new Error("MCP media must not use application data services."));
		const clients = provided.clients ?? (yield* createBackendClientsFx());
		const bridge = yield* createStudioMcpRequestBridgeFx({
			clients,
			writeDiagnosticRecordFx: () => unusedFx,
		});
		const sourceTransfers = yield* Semaphore.make(1);
		const runPromiseFn = <A, E>(
			operation: Effect.Effect<A, E, NodeServices.NodeServices>,
			options?: Effect.RunOptions,
		) => Effect.runPromise(operation.pipe(Effect.provide(NodeServices.layer)), options);
		const local = yield* createLocalBackendFx({
			clients,
			studioProjects,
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
				graphicsPreferences: {
					readFx: unusedFx,
					writeFx: () => unusedFx,
				},
				simpleModePreferences: {
					readFx: unusedFx,
					writeFx: () => unusedFx,
				},
				gameOnboardingPreferences: {
					readWriteRevisionFn: () => 0,
					acknowledgeIfUnchangedFx: () => Effect.void,
					readFx: unusedFx,
					writeFx: () => unusedFx,
				},
				cursorSizePreferences: {
					readFx: unusedFx,
					writeFx: () => unusedFx,
				},
				gameLanguagePreferences: {
					readFx: unusedFx,
					writeFx: () => unusedFx,
				},
				appearancePreferences: {
					readAccentFx: unusedFx,
				},
				cheatPreferences: {
					readFx: unusedFx,
					writeFx: () => unusedFx,
				},
				soundPreferences: {
					readFx: unusedFx,
					writeVolumeFx: () => unusedFx,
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
				ownership: studioProjects,
				diagnostics: {
					writeApplicationFx: () => unusedFx,
				},
				sourceTransfers,
				awaitIdleFx: unusedFx,
				importResourcesFx: () => unusedFx,
				notifyProjectChangedFn: () => {},
				...provided.projectBackend,
			},
			localStudio: {
				mcpFetchFn: toFetchHandler((request: IncomingMessage, response: ServerResponse) => {
					if (!ownership.handleRequestFn(request, response))
						response.writeHead(404).end();
				}),
				mcpBackend: {
					ownership,
					bridge,
					setContextFn: () => {},
					clearContextFn: () => {},
					...provided.mcpBackend,
				},
			},
		});
		return createLocalTestApiFn(local);
	},
);
