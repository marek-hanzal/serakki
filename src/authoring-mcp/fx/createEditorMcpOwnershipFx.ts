import type { EditorMcpProjectExecution } from "~/authoring-mcp/type/EditorMcpProjectExecution";
import type { createMcpDiagnosticHandlerFx } from "~/authoring-mcp/fx/createMcpDiagnosticHandlerFx";
import { Effect, Exit, Semaphore } from "effect";
import type { IncomingMessage, ServerResponse } from "node:http";

import type { EditorMcpCommandResultSchema } from "~/authoring-mcp/schema/EditorMcpCommandResultSchema";
import type { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";
import type { EditorMcpStatusSchema } from "~/authoring-mcp/schema/EditorMcpStatusSchema";
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { createMcpHttpHandlerFx } from "~/authoring-mcp/fx/createMcpHttpHandlerFx";

export namespace createEditorMcpOwnershipFx {
	export interface Output {
		readonly handleRequestFn: (request: IncomingMessage, response: ServerResponse) => boolean;
		readonly readLocalStatusFn: () => EditorMcpStatusSchema.Type;
		readonly readOverviewFx: Effect.Effect<EditorMcpOverviewSchema.Type, unknown, never>;
		readonly publishOverviewFx: Effect.Effect<void, unknown, never>;
		readonly startLocalFx: Effect.Effect<EditorMcpCommandResultSchema.Type, unknown, never>;
		readonly stopLocalFx: Effect.Effect<EditorMcpCommandResultSchema.Type, unknown, never>;
		readonly readProjectContextFn: () => string | undefined;
		readonly setProjectContextFn: (projectId: string) => void;
		readonly clearProjectContextFn: (projectId: string) => void;
		readonly resetProjectContextFn: () => void;
		readonly closeFx: Effect.Effect<void, unknown, never>;
		readonly closeSyncFn: () => void;
	}
}

export namespace createEditorMcpOwnershipFx {
	export interface Props extends EditorMcpProjectExecution {
		readonly port: number;
		readonly writeMcpLogFx?: (
			record: createMcpDiagnosticHandlerFx.Record,
		) => Effect.Effect<void, unknown, never>;
		readonly editor: EditorProjectServiceOwnership;
		readonly notifyOverviewChangedFn: (overview: EditorMcpOverviewSchema.Type) => void;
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
export const createEditorMcpOwnershipFx = Effect.fn("createEditorMcpOwnershipFx")(function* ({
	port,
	writeMcpLogFx,
	editor,
	boardCommandFx,
	refreshProjectFx,
	notifyOverviewChangedFn,
	notifyProjectChangedFn,
	runPromiseFn,
}: createEditorMcpOwnershipFx.Props) {
	let localStatus: EditorMcpStatusSchema.Type =
		editor.type === "ready"
			? {
					type: "inactive",
				}
			: {
					type: "unavailable",
					message: editor.message,
				};
	let projectContext: string | undefined;
	const commandLock = yield* Semaphore.make(1);
	const mcpHttp = yield* createMcpHttpHandlerFx({
		writeMcpLogFx,
		editor,
		boardCommandFx,
		refreshProjectFx,
		notifyProjectChangedFn,
		readProjectContextFn: () => projectContext,
		readLocalStatusFn: () => localStatus,
		runPromiseFn,
	});
	const readOverviewFx = Effect.sync(
		() =>
			({
				port,
				local: localStatus,
			}) satisfies EditorMcpOverviewSchema.Type,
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
			localStatus =
				editor.type === "ready"
					? {
							type: "inactive",
						}
					: {
							type: "unavailable",
							message: editor.message,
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
		readProjectContextFn: () => projectContext,
		setProjectContextFn: (projectId) => {
			if (projectContext !== projectId) mcpHttp.clearBoardScreenshotsFn();
			projectContext = projectId;
		},
		clearProjectContextFn: (projectId) => {
			if (projectContext !== projectId) return;
			mcpHttp.clearBoardScreenshotsFn();
			projectContext = undefined;
		},
		resetProjectContextFn: () => {
			mcpHttp.clearBoardScreenshotsFn();
			projectContext = undefined;
		},
		closeFx: commandLock.withPermits(1)(mcpHttp.closeFx),
		closeSyncFn: mcpHttp.closeSyncFn,
	} satisfies createEditorMcpOwnershipFx.Output;
});
