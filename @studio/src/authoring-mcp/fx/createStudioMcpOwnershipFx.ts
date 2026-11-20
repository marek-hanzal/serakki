import type { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { StudioProjectBuildSchema } from "~studio/studio-build/schema/StudioProjectBuildSchema";
import { createMcpEvidenceFx } from "~studio/authoring-mcp/fx/createMcpEvidenceFx";
import type { StudioMcpProjectExecution } from "~studio/authoring-mcp/type/StudioMcpProjectExecution";
import type { StudioMcpRunPromiseFn } from "~studio/authoring-mcp/type/StudioMcpRunPromiseFn";
import type { createMcpDiagnosticHandlerFx } from "~studio/authoring-mcp/fx/createMcpDiagnosticHandlerFx";
import { Cause, Effect } from "effect";
import type { IncomingMessage, ServerResponse } from "node:http";

import type { StudioProjectServiceOwnership } from "~studio/project-authoring/service/StudioProjectServiceOwnership";
import { createMcpHttpHandlerFx } from "~studio/authoring-mcp/fx/createMcpHttpHandlerFx";

export namespace createStudioMcpOwnershipFx {
	export interface Output {
		readonly handleRequestFn: (request: IncomingMessage, response: ServerResponse) => boolean;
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
		readonly writeMcpLogFx?: (
			record: createMcpDiagnosticHandlerFx.Record,
		) => Effect.Effect<void, unknown, never>;
		readonly studio: StudioProjectServiceOwnership;
		readonly notifyProjectChangedFn: (projectId: string) => void;
		readonly runPromiseFn: StudioMcpRunPromiseFn;
	}
}

/** Owns MCP access, started with Studio storage, and project context on the application listener. */
export const createStudioMcpOwnershipFx = Effect.fn("createStudioMcpOwnershipFx")(function* ({
	writeMcpLogFx,
	studio,
	boardCommandFx,
	refreshProjectFx,
	notifyProjectChangedFn,
	runPromiseFn,
}: createStudioMcpOwnershipFx.Props) {
	let projectContext: string | undefined;
	let projectContextEpoch = 0;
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
		runPromiseFn,
	});
	// A failed start leaves the route answering 503; its cause belongs to the MCP diagnostic log.
	if (studio.type === "ready")
		yield* mcpHttp.startFx.pipe(
			Effect.catchCause((cause) =>
				(
					writeMcpLogFx?.({
						level: "error",
						message: "Studio MCP could not start",
						body: Cause.pretty(cause),
					}) ?? Effect.void
				).pipe(Effect.ignore),
			),
		);
	return {
		handleRequestFn: mcpHttp.handleRequestFn,
		captureBuildFx: (projectId, buildFx) =>
			Effect.suspend(() => {
				if (!mcpHttp.isReadyFn() || projectContext !== projectId) return buildFx;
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
		closeFx: mcpHttp.closeFx,
		closeSyncFn: mcpHttp.closeSyncFn,
	} satisfies createStudioMcpOwnershipFx.Output;
});
