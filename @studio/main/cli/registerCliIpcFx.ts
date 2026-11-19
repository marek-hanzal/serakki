import { app, ipcMain, type IpcMainInvokeEvent, type WebContents } from "electron";
import { Effect } from "effect";

import { SerakkiElectronApi } from "~studio-electron/contract/SerakkiElectronApi";
import { ElectronMainRuntime } from "../ElectronMainRuntime";
import type { TrustedRenderer } from "../security/TrustedRenderer";
import type { NativeClientAdmission } from "../security/NativeClientAdmission";
import type { Completion } from "./createCompletionFx";
import type { Installation } from "./createInstallationFx";

let registered = false;

/** Registers CLI filesystem capabilities behind the trusted renderer boundary. */
export const registerCliIpcFx = Effect.fn("registerCliIpcFx")(
	({
		captureClientFn,
		completion,
		installation,
		trustedRenderer,
	}: {
		readonly captureClientFn: (sender: WebContents) => NativeClientAdmission;
		readonly completion: Completion;
		readonly installation: Installation;
		readonly trustedRenderer: TrustedRenderer;
	}) =>
		Effect.sync(() => {
			if (registered) return;
			registered = true;
			const runAuthorizedFn = <Value, Error>(
				event: IpcMainInvokeEvent,
				operation: Effect.Effect<Value, Error, never>,
			) => {
				const client = captureClientFn(event.sender);
				return ElectronMainRuntime.runPromise(
					trustedRenderer
						.assertTrustedIpcSenderFx(event)
						.pipe(Effect.andThen(client.withActiveFx(operation))),
				);
			};
			const handlers = [
				[
					SerakkiElectronApi.channels.cliStatus,
					(event: IpcMainInvokeEvent) =>
						runAuthorizedFn(event, installation.readStatusFx),
				],
				[
					SerakkiElectronApi.channels.cliInstall,
					(event: IpcMainInvokeEvent) => runAuthorizedFn(event, installation.installFx),
				],
				[
					SerakkiElectronApi.channels.cliReplace,
					(event: IpcMainInvokeEvent) => runAuthorizedFn(event, installation.replaceFx),
				],
				[
					SerakkiElectronApi.channels.cliUninstall,
					(event: IpcMainInvokeEvent) => runAuthorizedFn(event, installation.uninstallFx),
				],
				[
					SerakkiElectronApi.channels.cliCompletionStatus,
					(event: IpcMainInvokeEvent) => runAuthorizedFn(event, completion.readStatusFx),
				],
				[
					SerakkiElectronApi.channels.cliCompletionInstall,
					(event: IpcMainInvokeEvent) => runAuthorizedFn(event, completion.installFx),
				],
				[
					SerakkiElectronApi.channels.cliCompletionReplace,
					(event: IpcMainInvokeEvent) => runAuthorizedFn(event, completion.replaceFx),
				],
				[
					SerakkiElectronApi.channels.cliCompletionUninstall,
					(event: IpcMainInvokeEvent) => runAuthorizedFn(event, completion.uninstallFx),
				],
			] as const;
			for (const [channel, handlerFn] of handlers) ipcMain.handle(channel, handlerFn);
			app.once("will-quit", () => {
				for (const [channel] of handlers) ipcMain.removeHandler(channel);
				registered = false;
			});
		}),
);
