import { app, ipcMain, type IpcMainInvokeEvent, type WebContents } from "electron";
import { Effect } from "effect";
import { match } from "ts-pattern";

import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { EditorMcpCommandSchema } from "~/authoring-mcp/schema/EditorMcpCommandSchema";
import { EditorMcpConfigurationSchema } from "~/authoring-mcp/schema/EditorMcpConfigurationSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ElectronMainRuntime } from "~electron/main/ElectronMainRuntime";
import type { TrustedRenderer } from "~electron/main/security/TrustedRenderer";
import type { ServerOwnership } from "~/authoring-mcp/http/createEditorMcpOwnershipFx";
import type { EditorMcpRequestBridge } from "../fx/createEditorMcpRequestBridgeFx";

let registered = false;

const watchedProjectContextSenders = new WeakSet<WebContents>();

export namespace registerEditorMcpPreferencesIpcFx {
	export interface Props {
		readonly trustedRenderer: TrustedRenderer;
		readonly ownership: ServerOwnership;
		readonly mcpRequestBridge: EditorMcpRequestBridge;
	}
}

/** Registers global MCP lifecycle/configuration independently from project persistence. */
export const registerEditorMcpPreferencesIpcFx = Effect.fn("registerEditorMcpPreferencesIpcFx")(
	({ trustedRenderer, ownership, mcpRequestBridge }: registerEditorMcpPreferencesIpcFx.Props) =>
		Effect.sync(() => {
			if (registered) return;
			registered = true;
			const runAuthorizedFn = <Value, Error>(
				event: IpcMainInvokeEvent,
				operation: Effect.Effect<Value, Error, never>,
			) =>
				ElectronMainRuntime.runPromise(
					trustedRenderer.assertTrustedIpcSenderFx(event).pipe(Effect.andThen(operation)),
				);
			const watchProjectContextSenderFn = (sender: WebContents) => {
				if (watchedProjectContextSenders.has(sender)) return;
				watchedProjectContextSenders.add(sender);
				sender.on("did-start-navigation", (_event, _url, isInPlace, isMainFrame) => {
					if (isMainFrame && !isInPlace) {
						const projectId = ownership.readProjectContextFn();
						if (projectId !== undefined)
							mcpRequestBridge.clearOwnerFn(sender, projectId);
						ownership.resetProjectContextFn();
					}
				});
				sender.once("destroyed", () => {
					const projectId = ownership.readProjectContextFn();
					if (projectId !== undefined) mcpRequestBridge.clearOwnerFn(sender, projectId);
					ownership.resetProjectContextFn();
				});
			};
			ipcMain.handle(SerakkiElectronApi.channels.editorMcpOverviewRead, (event) =>
				runAuthorizedFn(event, ownership.readOverviewFx),
			);
			ipcMain.handle(SerakkiElectronApi.channels.editorMcpConfigure, (event, candidate) =>
				runAuthorizedFn(
					event,
					Effect.try({
						try: () => EditorMcpConfigurationSchema.parse(candidate),
						catch: (cause) => cause,
					}).pipe(Effect.flatMap(ownership.configureFx)),
				),
			);
			ipcMain.handle(SerakkiElectronApi.channels.editorMcpCommand, (event, candidate) =>
				runAuthorizedFn(
					event,
					Effect.try({
						try: () => EditorMcpCommandSchema.parse(candidate),
						catch: (cause) => cause,
					}).pipe(
						Effect.flatMap((command) =>
							match(command)
								.with("start-local", () => ownership.startLocalFx)
								.with("stop-local", () => ownership.stopLocalFx)
								.with("start-remote", () => ownership.startRemoteFx)
								.with("stop-remote", () => ownership.stopRemoteFx)
								.with("reset-remote-auth", () => ownership.resetRemoteAuthFx)
								.exhaustive(),
						),
					),
				),
			);
			ipcMain.handle(
				SerakkiElectronApi.channels.editorMcpProjectContextSet,
				(event, candidate) =>
					runAuthorizedFn(
						event,
						Effect.try({
							try: () => IdSchema.parse(candidate),
							catch: (cause) => cause,
						}).pipe(
							Effect.tap((projectId) =>
								Effect.sync(() => {
									watchProjectContextSenderFn(event.sender);
									ownership.setProjectContextFn(projectId);
									mcpRequestBridge.setOwnerFn(event.sender, projectId);
								}),
							),
							Effect.asVoid,
						),
					),
			);
			ipcMain.handle(
				SerakkiElectronApi.channels.editorMcpProjectContextClear,
				(event, candidate) =>
					runAuthorizedFn(
						event,
						Effect.try({
							try: () => IdSchema.parse(candidate),
							catch: (cause) => cause,
						}).pipe(
							Effect.tap((projectId) =>
								Effect.sync(() => {
									mcpRequestBridge.clearOwnerFn(event.sender, projectId);
									ownership.clearProjectContextFn(projectId);
								}),
							),
							Effect.asVoid,
						),
					),
			);
			app.once("will-quit", () => {
				for (const channel of [
					SerakkiElectronApi.channels.editorMcpOverviewRead,
					SerakkiElectronApi.channels.editorMcpConfigure,
					SerakkiElectronApi.channels.editorMcpCommand,
					SerakkiElectronApi.channels.editorMcpProjectContextSet,
					SerakkiElectronApi.channels.editorMcpProjectContextClear,
				]) {
					ipcMain.removeHandler(channel);
				}
				registered = false;
			});
		}),
);
