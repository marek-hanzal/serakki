import * as NodeServices from "@effect/platform-node/NodeServices";
import type { StudioEventSchema } from "~studio/client/schema/StudioEventSchema";
import { Effect, Semaphore } from "effect";
import type { StudioLocalBackend } from "~studio/server/service/StudioLocalBackend";
import { StudioLocalBackendBrand } from "~studio/server/constant/StudioLocalBackendBrand";
import { createLocalTestApiFn } from "~test/server/serverfn/createLocalTestApiFn";
import { createBackendClientsFx } from "~/client/fx/createBackendClientsFx";
import { createStudioCommandBridgeFx } from "~studio/studio-command/fx/createStudioCommandBridgeFx";
import type { createStudioMcpOwnershipFx } from "~studio/authoring-mcp/fx/createStudioMcpOwnershipFx";
import type { StudioProjectServiceOwnership } from "~studio/project-authoring/service/StudioProjectServiceOwnership";
import type { BackendClients } from "~/client/service/BackendClients";
import type { StudioMcpBackend } from "~studio/authoring-mcp/service/StudioMcpBackend";
import type { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
/** Unused capabilities fail if a request escapes its tested backend boundary. */
export const createApplicationApiTestHarnessFx = Effect.fn("createApplicationApiTestHarnessFx")(
	function* (
		ownership: createStudioMcpOwnershipFx.Output,
		studioProjects: StudioProjectServiceOwnership,
		provided: {
			readonly clients?: BackendClients<StudioEventSchema.Type>;
			readonly localEvents?: boolean;
			readonly mcpBackend?: Partial<StudioMcpBackend>;
			readonly projectBackend?: Partial<ProjectBackend>;
			readonly releaseClientFn?: (id: string) => Promise<void>;
		} = {},
	) {
		const unusedFx = Effect.die(new Error("MCP media must not use application data services."));
		const clients =
			provided.clients ?? (yield* createBackendClientsFx<StudioEventSchema.Type>());
		const bridge = yield* createStudioCommandBridgeFx({
			clients,
			writeDiagnosticRecordFx: () => unusedFx,
		});
		const sourceTransfers = yield* Semaphore.make(1);
		const runPromiseFn = <A, E>(
			operation: Effect.Effect<A, E, NodeServices.NodeServices>,
			options?: Effect.RunOptions,
		) => Effect.runPromise(operation.pipe(Effect.provide(NodeServices.layer)), options);
		const local: StudioLocalBackend = {
			[StudioLocalBackendBrand]: true,
			clients,
			runPromiseFn,
			releaseClientFn: provided.releaseClientFn ?? (async () => {}),
			preferences: {
				graphicsPreferences: {
					readFx: unusedFx,
					writeFx: () => unusedFx,
				},
				cursorSizePreferences: {
					readFx: unusedFx,
					writeFx: () => unusedFx,
				},
				soundPreferences: {
					readFx: unusedFx,
					writeVolumeFx: () => unusedFx,
				},
			},
			diagnostics: {
				writeFx: () => unusedFx,
				writeApplicationFx: () => unusedFx,
			},
			projectBackend: {
				ownership: studioProjects,
				diagnostics: {
					writeApplicationFx: () => unusedFx,
				},
				sourceTransfers,
				awaitIdleFx: () => unusedFx,
				importResourcesFx: () => unusedFx,
				notifyProjectChangedFn: () => {},
				...provided.projectBackend,
			},
			commandBridge: bridge,
			mcpBackend: {
				ownership,
				setContextFn: () => {},
				clearContextFn: () => {},
				...provided.mcpBackend,
			},
		};
		return createLocalTestApiFn(local);
	},
);
