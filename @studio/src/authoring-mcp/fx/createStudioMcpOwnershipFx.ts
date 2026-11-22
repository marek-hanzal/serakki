import { Cause, Effect, Exit, FiberSet, Scope } from "effect";
import { createMcpHttpHandlerFx } from "~studio/authoring-mcp/fx/createMcpHttpHandlerFx";
import type { StudioMcpHost } from "~studio/authoring-mcp/type/StudioMcpHost";

export namespace createStudioMcpOwnershipFx {
	export interface Output {
		readonly fetchFn: (request: Request) => Response | Promise<Response>;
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
		const readProjectContextFn = () => projectContext;
		const mcpHttp = yield* createMcpHttpHandlerFx({
			...host,
			writeMcpLogFx,
			studio,
			readProjectContextFn,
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
			readProjectContextFn,
			setProjectContextFn: (projectId) => {
				projectContext = projectId;
			},
			clearProjectContextFn: (projectId) => {
				if (projectContext === projectId) projectContext = undefined;
			},
			resetProjectContextFn: () => {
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
