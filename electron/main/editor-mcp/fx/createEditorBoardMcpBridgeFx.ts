import { ipcMain, type WebContents } from "electron";
import { Effect } from "effect";
import { randomUUID } from "node:crypto";

import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import type { DiagnosticRecord } from "~electron/contract/diagnostics/DiagnosticRecord";
import { BoardCommandRequestFailureSchema } from "~/editor-board/schema/BoardCommandRequestFailureSchema";
import { BoardCommandBatchResultSchema } from "~/editor-board/schema/BoardCommandBatchResultSchema";

type BoardSender = Pick<WebContents, "send" | "isDestroyed">;

export interface EditorBoardMcpBridge {
	readonly setOwnerFn: (sender: BoardSender, projectId: string) => void;
	readonly clearOwnerFn: (sender: BoardSender, projectId: string) => void;
	readonly runFx: (
		projectId: string,
		commands: BoardCommandSchema.Type["commands"],
	) => Effect.Effect<BoardCommandBatchResultSchema.Type, unknown, never>;
	readonly closeFn: () => void;
}

/** Correlates MCP requests with the exact trusted renderer that owns the open project. */
export const createEditorBoardMcpBridgeFx = Effect.fn("createEditorBoardMcpBridgeFx")(function* ({
	writeDiagnosticRecordFx,
}: {
	readonly writeDiagnosticRecordFx: (record: DiagnosticRecord) => Effect.Effect<void, unknown>;
}) {
	const runPromiseFn = Effect.runPromiseWith(yield* Effect.context<never>());
	return yield* Effect.sync((): EditorBoardMcpBridge => {
		const recordFn = (
			event: string,
			requestId: string,
			data: DiagnosticRecord["data"] = {},
		) => {
			void runPromiseFn(
				Effect.suspend(() =>
					writeDiagnosticRecordFx({
						category: [
							"editor",
							"board",
						],
						level: event === "board-request-failed" ? "warning" : "info",
						event,
						data: {
							requestId,
							...data,
						},
					}),
				).pipe(Effect.catchCause(() => Effect.void)),
			);
		};
		const failureFn = (
			failure: BoardCommandRequestFailureSchema.Type,
		): BoardCommandBatchResultSchema.Type => ({
			status: "failed",
			steps: [],
			screenshots: [],
			text: failure.message,
			failure,
		});
		let owner:
			| {
					sender: BoardSender;
					projectId: string;
			  }
			| undefined;
		const pending = new Map<
			string,
			{
				sender: BoardSender;
				projectId: string;
				resolveFn: (result: BoardCommandBatchResultSchema.Type) => void;

				cleanupFn: () => void;
			}
		>();
		const rejectPendingFn = (
			id: string,
			code: BoardCommandRequestFailureSchema.Type["code"],
			message: string,
		) => {
			const request = pending.get(id);
			if (request === undefined) return;
			pending.delete(id);
			request.cleanupFn();
			let cancellation: BoardCommandRequestFailureSchema.Type["cancellation"] =
				"not_requested";
			if (!request.sender.isDestroyed()) {
				try {
					request.sender.send(SerakkiElectronApi.channels.editorMcpBoardCancel, id);
					cancellation = "requested";
				} catch {
					/* A lost IPC sender cannot acknowledge cancellation. */
				}
			}
			recordFn("board-request-failed", id, {
				code,
				executionStatus: "unknown",
				cancellation,
				message,
			});
			request.resolveFn(
				failureFn({
					requestId: id,
					code,
					executionStatus: "unknown",
					cancellation,
					message,
				}),
			);
		};
		const clearOwnerFn = (sender: BoardSender, projectId: string) => {
			if (owner?.sender === sender && owner.projectId === projectId) owner = undefined;
			for (const [id, request] of pending) {
				if (request.sender !== sender || request.projectId !== projectId) continue;
				rejectPendingFn(
					id,
					"owner_changed",
					"The Editor Board project changed before the command completed.",
				);
			}
		};
		const onResponseFn = (event: Electron.IpcMainEvent, candidate: unknown) => {
			if (
				typeof candidate !== "object" ||
				candidate === null ||
				!("id" in candidate) ||
				typeof candidate.id !== "string"
			)
				return;
			const request = pending.get(candidate.id);
			const result = BoardCommandBatchResultSchema.safeParse(
				"result" in candidate ? candidate.result : undefined,
			);
			if (request === undefined) {
				// A late response is evidence, never a second settlement or cancellation confirmation for the caller.
				if (owner?.sender === event.sender && result.success)
					recordFn("board-request-late-response", candidate.id, {
						executionStatus:
							"failure" in result.data
								? result.data.failure.executionStatus
								: result.data.status,
						cancellation:
							"failure" in result.data
								? result.data.failure.cancellation
								: "not_requested",
					});
				return;
			}
			if (request.sender !== event.sender) return;
			pending.delete(candidate.id);
			request.cleanupFn();
			if (result.success) {
				recordFn("board-request-settled", candidate.id, {
					executionStatus:
						"failure" in result.data
							? result.data.failure.executionStatus
							: result.data.status,
					cancellation:
						"failure" in result.data
							? result.data.failure.cancellation
							: "not_requested",
				});
				request.resolveFn(result.data);
			} else {
				recordFn("board-request-failed", candidate.id, {
					code: "invalid_response",
					executionStatus: "unknown",
				});
				request.resolveFn(
					failureFn({
						requestId: candidate.id,
						code: "invalid_response",
						executionStatus: "unknown",
						cancellation: "not_requested",
						message: "Invalid Editor Board response.",
					}),
				);
			}
		};
		ipcMain.on(SerakkiElectronApi.channels.editorMcpBoardResponse, onResponseFn);
		return {
			setOwnerFn: (sender, projectId) => {
				if (
					owner !== undefined &&
					(owner.sender !== sender || owner.projectId !== projectId)
				)
					clearOwnerFn(owner.sender, owner.projectId);
				owner = {
					sender,
					projectId,
				};
			},
			clearOwnerFn,
			runFx: (projectId, commands) =>
				Effect.tryPromise({
					try: (signal) =>
						new Promise<BoardCommandBatchResultSchema.Type>((resolveFn) => {
							const id = randomUUID();
							recordFn("board-request-started", id, {
								commandCount: commands.length,
								timeoutMs: 120_000,
							});
							const target = owner;
							if (
								target === undefined ||
								target.projectId !== projectId ||
								target.sender.isDestroyed()
							) {
								recordFn("board-request-failed", id, {
									code: "admission",
									executionStatus: "not_started",
								});
								resolveFn(
									failureFn({
										requestId: id,
										code: "admission",
										executionStatus: "not_started",
										cancellation: "not_requested",
										message:
											"Open this project in the Editor before controlling its Board.",
									}),
								);
								return;
							}

							const timeout = setTimeout(
								() =>
									rejectPendingFn(
										id,
										"timeout",
										"Editor Board command timed out. Earlier steps may have committed; cancellation is not confirmed. Read a snapshot after execution settles before retrying.",
									),
								120_000,
							);
							const onAbortFn = () =>
								rejectPendingFn(
									id,
									"cancelled",
									"Editor Board command cancellation was requested; renderer settlement is unknown.",
								);
							signal.addEventListener("abort", onAbortFn, {
								once: true,
							});
							pending.set(id, {
								sender: target.sender,
								projectId,
								resolveFn,
								cleanupFn: () => {
									clearTimeout(timeout);
									signal.removeEventListener("abort", onAbortFn);
								},
							});
							try {
								target.sender.send(
									SerakkiElectronApi.channels.editorMcpBoardRequest,
									{
										id,
										projectId,
										commands,
									},
								);
							} catch (cause) {
								rejectPendingFn(
									id,
									"transport",
									cause instanceof Error ? cause.message : String(cause),
								);
							}
						}),
					catch: (cause) => cause,
				}),
			closeFn: () => {
				ipcMain.off(SerakkiElectronApi.channels.editorMcpBoardResponse, onResponseFn);
				for (const id of pending.keys())
					rejectPendingFn(
						id,
						"cancelled",
						"Editor MCP stopped; renderer settlement is unknown.",
					);
				owner = undefined;
			},
		};
	});
});
