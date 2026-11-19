import type { StudioMcpProjectExecution } from "~studio/authoring-mcp/type/StudioMcpProjectExecution";
import type { createMcpDiagnosticHandlerFx } from "~studio/authoring-mcp/fx/createMcpDiagnosticHandlerFx";
import { Effect, Exit, FiberSet, Scope } from "effect";

import type { StudioMcpOverviewSchema } from "~studio/authoring-mcp/schema/StudioMcpOverviewSchema";
import type { StudioProjectServiceOwnership } from "~studio/project-authoring/service/StudioProjectServiceOwnership";
import { createStudioMcpOwnershipFx } from "~studio/authoring-mcp/fx/createStudioMcpOwnershipFx";

export namespace createScopedStudioMcpOwnershipFx {
	export interface Props extends StudioMcpProjectExecution {
		readonly port: number;
		readonly writeMcpLogFx?: (
			record: createMcpDiagnosticHandlerFx.Record,
		) => Effect.Effect<void, unknown, never>;
		readonly studio: StudioProjectServiceOwnership;
		readonly notifyOverviewChangedFn: (overview: StudioMcpOverviewSchema.Type) => void;
		readonly notifyProjectChangedFn: (projectId: string) => void;
	}
}

/** Keeps MCP callbacks in their own Scope until application shutdown settles. */
export const createScopedStudioMcpOwnershipFx = Effect.fn("createScopedStudioMcpOwnershipFx")(
	function* ({
		port,
		writeMcpLogFx,
		studio,
		notifyOverviewChangedFn,
		notifyProjectChangedFn,
		boardCommandFx,
		refreshProjectFx,
	}: createScopedStudioMcpOwnershipFx.Props) {
		const callbackScope = yield* Scope.make();
		return yield* Effect.gen(function* () {
			const runPromiseFn = yield* FiberSet.makeRuntimePromise<never>().pipe(
				Scope.provide(callbackScope),
			);
			const ownership = yield* createStudioMcpOwnershipFx({
				port,
				writeMcpLogFx,
				studio,
				notifyOverviewChangedFn,
				notifyProjectChangedFn,
				runPromiseFn,
				boardCommandFx,
				refreshProjectFx,
			});
			const closeCallbacksFx = Scope.close(callbackScope, Exit.void);
			const scopedOwnership: createStudioMcpOwnershipFx.Output = {
				...ownership,
				closeFx: ownership.closeFx.pipe(Effect.ensuring(closeCallbacksFx)),
				closeSyncFn: () => {
					ownership.closeSyncFn();
					void Effect.runPromise(closeCallbacksFx).catch((cause) =>
						console.error("Studio MCP callbacks could not close.", cause),
					);
				},
			};
			return scopedOwnership;
		}).pipe(Effect.onError(() => Scope.close(callbackScope, Exit.void)));
	},
);
