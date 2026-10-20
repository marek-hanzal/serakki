import type { EditorMcpProjectExecution } from "~/authoring-mcp/type/EditorMcpProjectExecution";
import type { createMcpDiagnosticHandlerFx } from "~/authoring-mcp/fx/createMcpDiagnosticHandlerFx";
import { Effect, Exit, FiberSet, Scope } from "effect";

import type { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { createEditorMcpOwnershipFx } from "~/authoring-mcp/fx/createEditorMcpOwnershipFx";

export namespace createScopedEditorMcpOwnershipFx {
	export interface Props extends EditorMcpProjectExecution {
		readonly port: number;
		readonly writeMcpLogFx?: (
			record: createMcpDiagnosticHandlerFx.Record,
		) => Effect.Effect<void, unknown, never>;
		readonly editor: EditorProjectServiceOwnership;
		readonly notifyOverviewChangedFn: (overview: EditorMcpOverviewSchema.Type) => void;
		readonly notifyProjectChangedFn: (projectId: string) => void;
	}
}

/** Keeps MCP callbacks in their own Scope until application shutdown settles. */
export const createScopedEditorMcpOwnershipFx = Effect.fn("createScopedEditorMcpOwnershipFx")(
	function* ({
		port,
		writeMcpLogFx,
		editor,
		notifyOverviewChangedFn,
		notifyProjectChangedFn,
		boardCommandFx,
		refreshProjectFx,
	}: createScopedEditorMcpOwnershipFx.Props) {
		const callbackScope = yield* Scope.make();
		return yield* Effect.gen(function* () {
			const runPromiseFn = yield* FiberSet.makeRuntimePromise<never>().pipe(
				Scope.provide(callbackScope),
			);
			const ownership = yield* createEditorMcpOwnershipFx({
				port,
				writeMcpLogFx,
				editor,
				notifyOverviewChangedFn,
				notifyProjectChangedFn,
				runPromiseFn,
				boardCommandFx,
				refreshProjectFx,
			});
			const closeCallbacksFx = Scope.close(callbackScope, Exit.void);
			const scopedOwnership: createEditorMcpOwnershipFx.Output = {
				...ownership,
				closeFx: ownership.closeFx.pipe(Effect.ensuring(closeCallbacksFx)),
				closeSyncFn: () => {
					ownership.closeSyncFn();
					void Effect.runPromise(closeCallbacksFx).catch((cause) =>
						console.error("Editor MCP callbacks could not close.", cause),
					);
				},
			};
			return scopedOwnership;
		}).pipe(Effect.onError(() => Scope.close(callbackScope, Exit.void)));
	},
);
