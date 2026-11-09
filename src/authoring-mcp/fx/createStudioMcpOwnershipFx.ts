import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { StudioProjectBuildSchema } from "~/studio-build/schema/StudioProjectBuildSchema";
import { createMcpEvidenceFx } from "~/authoring-mcp/fx/createMcpEvidenceFx";
import type { StudioMcpProjectExecution } from "~/authoring-mcp/type/StudioMcpProjectExecution";
import type { createMcpDiagnosticHandlerFx } from "~/authoring-mcp/fx/createMcpDiagnosticHandlerFx";
import { Effect, Exit, Semaphore } from "effect";
import type { IncomingMessage, ServerResponse } from "node:http";

import type { StudioMcpCommandResultSchema } from "~/authoring-mcp/schema/StudioMcpCommandResultSchema";
import type { StudioMcpOverviewSchema } from "~/authoring-mcp/schema/StudioMcpOverviewSchema";
import type { StudioMcpStatusSchema } from "~/authoring-mcp/schema/StudioMcpStatusSchema";
import type { StudioProjectServiceOwnership } from "~/project-authoring/service/StudioProjectServiceOwnership";
import { createMcpHttpHandlerFx } from "~/authoring-mcp/fx/createMcpHttpHandlerFx";

export namespace createStudioMcpOwnershipFx {
	export interface Output {
		readonly handleRequestFn: (request: IncomingMessage, response: ServerResponse) => boolean;
		readonly readLocalStatusFn: () => StudioMcpStatusSchema.Type;
		readonly readOverviewFx: Effect.Effect<StudioMcpOverviewSchema.Type, unknown, never>;
		readonly publishOverviewFx: Effect.Effect<void, unknown, never>;
		readonly startLocalFx: Effect.Effect<StudioMcpCommandResultSchema.Type, unknown, never>;
		readonly stopLocalFx: Effect.Effect<StudioMcpCommandResultSchema.Type, unknown, never>;
		readonly captureBuildFx: (
			projectId: string,
			buildFx: Effect.Effect<StudioProjectBuildSchema.Type, ProjectRepositoryError>,
		) => Effect.Effect<StudioProjectBuildSchema.Type, ProjectRepositoryError>;
		readonly readProjectContextFn: () => string | undefined;
		readonly setProjectContextFn: (projectId: string) => void;
		readonly clearProjectContextFn: (projectId: string) => void;
		readonly resetProjectContextFn: () => void;
		readonly closeFx: Effect.Effect<void, unknown, never>;
		readonly closeSyncFn: () => void;
	}
}

export namespace createStudioMcpOwnershipFx {
	export interface Props extends StudioMcpProjectExecution {
		readonly port: number;
		readonly writeMcpLogFx?: (
			record: createMcpDiagnosticHandlerFx.Record,
		) => Effect.Effect<void, unknown, never>;
		readonly studio: StudioProjectServiceOwnership;
		readonly notifyOverviewChangedFn: (overview: StudioMcpOverviewSchema.Type) => void;
		readonly notifyProjectChangedFn: (projectId: string) => void;
		readonly runPromiseFn: <Value, Error>(
			effect: Effect.Effect<Value, Error, never>,
			options?: {
				readonly signal: AbortSignal;
			},
		) => Promise<Value>;
	}
}

/** Owns explicitly enabled MCP access and project context on the application listener. */
export const createStudioMcpOwnershipFx = Effect.fn("createStudioMcpOwnershipFx")(function* ({
	port,
	writeMcpLogFx,
	studio,
	boardCommandFx,
	refreshProjectFx,
	notifyOverviewChangedFn,
	notifyProjectChangedFn,
	runPromiseFn,
}: createStudioMcpOwnershipFx.Props) {
	let localStatus: StudioMcpStatusSchema.Type =
		studio.type === "ready"
			? {
					type: "inactive",
				}
			: {
					type: "unavailable",
					message: studio.message,
				};
	let projectContext: string | undefined;
	let projectContextEpoch = 0;
	const commandLock = yield* Semaphore.make(1);
	const readProjectContextFn = () => projectContext;
	const readProjectContextEpochFn = () => projectContextEpoch;
	const buildEvidence = yield* createMcpEvidenceFx(
		"build-evidence",
		readProjectContextFn,
		readProjectContextEpochFn,
	);
	const mcpHttp = yield* createMcpHttpHandlerFx({
		writeMcpLogFx,
		studio,
		boardCommandFx,
		refreshProjectFx,
		notifyProjectChangedFn,
		readProjectContextFn,
		readProjectContextEpochFn,
		registerBuildEvidenceFx: buildEvidence.registerFx,
		readLocalStatusFn: () => localStatus,
		runPromiseFn,
	});
	const readOverviewFx = Effect.sync(
		() =>
			({
				port,
				local: localStatus,
			}) satisfies StudioMcpOverviewSchema.Type,
	);
	const publishOverviewFx = readOverviewFx.pipe(
		Effect.tap((overview) => Effect.sync(() => notifyOverviewChangedFn(overview))),
		Effect.asVoid,
	);
	const startLocalFx = commandLock.withPermits(1)(
		Effect.gen(function* () {
			if (localStatus.type === "ready")
				return {
					overview: yield* readOverviewFx,
				};
			const result = yield* Effect.exit(mcpHttp.ensureStartedFx);
			if (Exit.isFailure(result)) {
				localStatus = {
					type: "unavailable",
					message: `The local MCP handler is unavailable: ${String(result.cause)}`,
				};
			} else {
				localStatus = {
					type: "ready",
				};
			}
			const overview = yield* readOverviewFx;
			yield* Effect.sync(() => notifyOverviewChangedFn(overview));
			return {
				overview,
			};
		}),
	);
	const stopLocalFx = commandLock.withPermits(1)(
		Effect.gen(function* () {
			projectContextEpoch++;
			localStatus =
				studio.type === "ready"
					? {
							type: "inactive",
						}
					: {
							type: "unavailable",
							message: studio.message,
						};
			const overview = yield* readOverviewFx;
			yield* Effect.sync(() => notifyOverviewChangedFn(overview));
			return {
				overview,
			};
		}),
	);
	return {
		handleRequestFn: mcpHttp.handleRequestFn,
		readLocalStatusFn: () => localStatus,
		readOverviewFx,
		publishOverviewFx,
		startLocalFx,
		stopLocalFx,
		captureBuildFx: (projectId, buildFx) =>
			Effect.suspend(() => {
				if (localStatus.type !== "ready" || projectContext !== projectId) return buildFx;
				const epoch = projectContextEpoch;
				return buildFx.pipe(
					Effect.tap(({ projectId, version, revision, contentHash, size }) =>
						buildEvidence.publishFx({
							epoch,
							projectId,
							segment: `r-${revision}`,
							name: `Studio Build ${version} (compiled revision ${revision})`,
							text: JSON.stringify({
								projectId,
								version,
								revision,
								contentHash,
								size,
							}),
						}),
					),
				);
			}),
		readProjectContextFn,
		setProjectContextFn: (projectId) => {
			if (projectContext !== projectId) {
				projectContextEpoch++;
				mcpHttp.clearBoardScreenshotsFn();
			}
			projectContext = projectId;
		},
		clearProjectContextFn: (projectId) => {
			if (projectContext !== projectId) return;
			projectContextEpoch++;
			mcpHttp.clearBoardScreenshotsFn();
			projectContext = undefined;
		},
		resetProjectContextFn: () => {
			projectContextEpoch++;
			mcpHttp.clearBoardScreenshotsFn();
			projectContext = undefined;
		},
		closeFx: commandLock.withPermits(1)(mcpHttp.closeFx),
		closeSyncFn: mcpHttp.closeSyncFn,
	} satisfies createStudioMcpOwnershipFx.Output;
});
