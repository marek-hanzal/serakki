import { ipcMain, type WebContents } from "electron";
import { Effect } from "effect";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import type { BoardCommandBatchResult } from "~/editor-board/type/BoardCommandBatchResult";

const BoardResponseSchema: z.ZodType<BoardCommandBatchResult> = z.object({
	status: z.enum([
		"success",
		"failed",
	]),
	steps: z
		.array(
			z.object({
				id: z.string(),
				type: z.union(
					BoardCommandSchema.shape.commands.element.options.map(
						(command) => command.shape.type,
					),
				),
				status: z.enum([
					"success",
					"failed",
					"skipped",
				]),
				error: z.string().optional(),
			}),
		)
		.max(64),
	text: z.string(),
	screenshots: z
		.array(
			z.object({
				id: z.string(),
				dataUrl: z.string().max(24 * 1024 * 1024),
			}),
		)
		.max(4),
});

type BoardSender = Pick<WebContents, "send" | "isDestroyed">;

export interface EditorBoardMcpBridge {
	readonly setOwnerFn: (sender: BoardSender, projectId: string) => void;
	readonly clearOwnerFn: (sender: BoardSender, projectId: string) => void;
	readonly runFx: (
		projectId: string,
		commands: BoardCommandSchema.Type["commands"],
	) => Effect.Effect<BoardCommandBatchResult, unknown, never>;
	readonly closeFn: () => void;
}

/** Correlates MCP requests with the exact trusted renderer that owns the open project. */
export const createEditorBoardMcpBridgeFx = Effect.sync((): EditorBoardMcpBridge => {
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
			resolveFn: (result: BoardCommandBatchResult) => void;
			rejectFn: (error: Error) => void;
			cleanupFn: () => void;
		}
	>();
	const rejectPendingFn = (id: string, error: Error) => {
		const request = pending.get(id);
		if (request === undefined) return;
		pending.delete(id);
		request.cleanupFn();
		if (!request.sender.isDestroyed())
			request.sender.send(SerakkiElectronApi.channels.editorMcpBoardCancel, id);
		request.rejectFn(error);
	};
	const clearOwnerFn = (sender: BoardSender, projectId: string) => {
		if (owner?.sender === sender && owner.projectId === projectId) owner = undefined;
		for (const [id, request] of pending) {
			if (request.sender !== sender || request.projectId !== projectId) continue;
			rejectPendingFn(
				id,
				new Error("The Editor Board project changed before the command completed."),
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
		if (request === undefined || request.sender !== event.sender) return;
		pending.delete(candidate.id);
		request.cleanupFn();
		if ("error" in candidate && typeof candidate.error === "string")
			request.rejectFn(new Error(candidate.error));
		else {
			const result = BoardResponseSchema.safeParse(
				"result" in candidate ? candidate.result : undefined,
			);
			if (result.success) request.resolveFn(result.data);
			else request.rejectFn(new Error("Invalid Editor Board response."));
		}
	};
	ipcMain.on(SerakkiElectronApi.channels.editorMcpBoardResponse, onResponseFn);
	return {
		setOwnerFn: (sender, projectId) => {
			if (owner !== undefined && (owner.sender !== sender || owner.projectId !== projectId))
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
					new Promise<BoardCommandBatchResult>((resolveFn, rejectFn) => {
						const target = owner;
						if (
							target === undefined ||
							target.projectId !== projectId ||
							target.sender.isDestroyed()
						) {
							rejectFn(
								new Error(
									"Open this project in the Editor before controlling its Board.",
								),
							);
							return;
						}
						const id = randomUUID();
						const timeout = setTimeout(
							() =>
								rejectPendingFn(
									id,
									new Error(
										"Editor Board command timed out. Earlier steps may have committed; read a snapshot before retrying.",
									),
								),
							120_000,
						);
						const onAbortFn = () =>
							rejectPendingFn(id, new Error("Editor Board command was cancelled."));
						signal.addEventListener("abort", onAbortFn, {
							once: true,
						});
						pending.set(id, {
							sender: target.sender,
							projectId,
							resolveFn,
							rejectFn,
							cleanupFn: () => {
								clearTimeout(timeout);
								signal.removeEventListener("abort", onAbortFn);
							},
						});
						try {
							target.sender.send(SerakkiElectronApi.channels.editorMcpBoardRequest, {
								id,
								projectId,
								commands,
							});
						} catch (cause) {
							rejectPendingFn(
								id,
								cause instanceof Error ? cause : new Error(String(cause)),
							);
						}
					}),
				catch: (cause) => cause,
			}),
		closeFn: () => {
			ipcMain.off(SerakkiElectronApi.channels.editorMcpBoardResponse, onResponseFn);
			for (const id of pending.keys()) rejectPendingFn(id, new Error("Editor MCP stopped."));
			owner = undefined;
		},
	};
});
