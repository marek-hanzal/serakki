import { ipcMain, type WebContents } from "electron";
import { Effect } from "effect";
import { randomUUID } from "node:crypto";

import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";

export interface EditorBoardMcpBridge {
	readonly setOwnerFn: (sender: WebContents, projectId: string) => void;
	readonly clearOwnerFn: (sender: WebContents, projectId: string) => void;
	readonly runFx: (
		projectId: string,
		commands: BoardCommandSchema.Type["commands"],
	) => Effect.Effect<string, unknown, never>;
	readonly closeFn: () => void;
}

/** Correlates MCP requests with the exact trusted renderer that owns the open project. */
export const createEditorBoardMcpBridgeFx = Effect.sync((): EditorBoardMcpBridge => {
	let owner:
		| {
				sender: WebContents;
				projectId: string;
		  }
		| undefined;
	const pending = new Map<
		string,
		{
			sender: WebContents;
			projectId: string;
			resolveFn: (text: string) => void;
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
	const clearOwnerFn = (sender: WebContents, projectId: string) => {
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
		else if ("text" in candidate && typeof candidate.text === "string")
			request.resolveFn(candidate.text);
		else request.rejectFn(new Error("Invalid Editor Board response."));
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
					new Promise<string>((resolveFn, rejectFn) => {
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
