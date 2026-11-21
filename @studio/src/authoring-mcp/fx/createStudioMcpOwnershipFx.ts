import type { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { StudioProjectBuildSchema } from "~studio/studio-build/schema/StudioProjectBuildSchema";
import { createMcpEvidenceFx } from "~studio/authoring-mcp/fx/createMcpEvidenceFx";
import { Cause, Effect, Exit, FiberSet, Scope } from "effect";
import { createMcpHttpHandlerFx } from "~studio/authoring-mcp/fx/createMcpHttpHandlerFx";
import type { StudioMcpHost } from "~studio/authoring-mcp/type/StudioMcpHost";

export namespace createStudioMcpOwnershipFx {
	export interface Output {
		readonly fetchFn: (request: Request) => Response | Promise<Response>;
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

/**
 * Owns MCP access, started with Studio storage, and project context on the application listener.
 * Tool callbacks run in the owner's Scope, so close settles them before it completes.
 */
export const createStudioMcpOwnershipFx = Effect.fn("createStudioMcpOwnershipFx")(function* ({
	writeMcpLogFx,
	studio,
	...host
}: StudioMcpHost) {
	const callbackScope = yield* Scope.make();
	const closeCallbacksFx = Scope.close(callbackScope, Exit.void);
	return yield* Effect.gen(function* () {
		const runPromiseFn = yield* FiberSet.makeRuntimePromise<never>().pipe(
			Scope.provide(callbackScope),
		);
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
			...host,
			writeMcpLogFx,
			studio,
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
			fetchFn: mcpHttp.fetchFn,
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
			closeFx: mcpHttp.closeFx.pipe(Effect.ensuring(closeCallbacksFx)),
			closeSyncFn: () => {
				mcpHttp.closeSyncFn();
				void Effect.runPromise(closeCallbacksFx).catch((cause) =>
					console.error("Studio MCP callbacks could not close.", cause),
				);
			},
		} satisfies createStudioMcpOwnershipFx.Output;
	}).pipe(Effect.onError(() => closeCallbacksFx));
});
