import type { Event, WebContentsDidStartNavigationEventParams } from "electron";
import {
	ipcMain,
	utilityProcess,
	type IpcMainEvent,
	type UtilityProcess,
	type WebContents,
} from "electron";
import { Effect } from "effect";
import { fileURLToPath } from "node:url";
import { SerakkiElectronApi } from "../contract/SerakkiElectronApi";
import type { TrustedRenderer } from "./security/TrustedRenderer";
import { readDesktopEngineAddonPathFx } from "./readDesktopEngineAddonPathFx";

/** Main owns the engine process lifetime and fixed module paths; gameplay travels over the transferred port. */
export const registerGameEngineIpcFx = Effect.fn("registerGameEngineIpcFx")(function* (
	trustedRenderer: TrustedRenderer,
) {
	const addon = yield* readDesktopEngineAddonPathFx;
	const connections = new Map<
		string,
		{
			readonly sender: WebContents;
			readonly process: UtilityProcess;
		}
	>();
	const sendStatusFn = (sender: WebContents, connectionId: string, kind: "ready" | "lost") => {
		if (!sender.isDestroyed())
			sender.send(SerakkiElectronApi.channels.engineStatus, {
				connectionId,
				kind,
			});
	};
	const retireFn = (connectionId: string) => {
		const connection = connections.get(connectionId);
		if (connection === undefined) return;
		connections.delete(connectionId);
		connection.process.kill();
	};
	const connectFn = (event: IpcMainEvent, candidate: unknown) => {
		const connectionId =
			typeof candidate === "object" &&
			candidate !== null &&
			"connectionId" in candidate &&
			typeof candidate.connectionId === "string"
				? candidate.connectionId
				: null;
		const [port] = event.ports;
		if (
			// biome-ignore lint/plugin/review-long-condition: Connection format, port count, live-process quota and trusted sender must all pass before forking the engine process.
			connectionId === null ||
			!/^[a-zA-Z0-9-]{1,128}$/.test(connectionId) ||
			event.ports.length !== 1 ||
			connections.has(connectionId) ||
			connections.size >= 16 ||
			!trustedRenderer.isTrustedIpcSenderFn(event)
		) {
			for (const rejected of event.ports) rejected.close();
			return;
		}
		const sender = event.sender;
		try {
			const child = utilityProcess.fork(
				fileURLToPath(new URL("./game-engine.mjs", import.meta.url)),
				[],
				{
					serviceName: "Serakki Engine",
					stdio: "inherit",
				},
			);
			connections.set(connectionId, {
				sender,
				process: child,
			});
			const retireOwnerFn = () => retireFn(connectionId);
			const navigateFn = (details: Event<WebContentsDidStartNavigationEventParams>) => {
				if (details.isMainFrame && !details.isSameDocument) retireFn(connectionId);
			};
			sender.once("destroyed", retireOwnerFn);
			sender.once("render-process-gone", retireOwnerFn);
			sender.on("did-start-navigation", navigateFn);
			child.once("exit", () => {
				connections.delete(connectionId);
				sender.removeListener("destroyed", retireOwnerFn);
				sender.removeListener("render-process-gone", retireOwnerFn);
				sender.removeListener("did-start-navigation", navigateFn);
				sendStatusFn(sender, connectionId, "lost");
			});
			child.once("message", (message: unknown) => {
				if (message === "ready" && connections.get(connectionId)?.process === child)
					sendStatusFn(sender, connectionId, "ready");
				else retireFn(connectionId);
			});
			child.postMessage(
				{
					addon,
				},
				[
					port,
				],
			);
		} catch {
			port.close();
			retireFn(connectionId);
			sendStatusFn(sender, connectionId, "lost");
		}
	};
	const closeFn = (event: IpcMainEvent, connectionId: unknown) => {
		if (typeof connectionId !== "string" || !trustedRenderer.isTrustedIpcSenderFn(event))
			return;
		if (connections.get(connectionId)?.sender === event.sender) retireFn(connectionId);
	};
	yield* Effect.acquireRelease(
		Effect.sync(() => {
			ipcMain.on(SerakkiElectronApi.channels.engineConnect, connectFn);
			ipcMain.on(SerakkiElectronApi.channels.engineClose, closeFn);
		}),
		() =>
			Effect.sync(() => {
				ipcMain.removeListener(SerakkiElectronApi.channels.engineConnect, connectFn);
				ipcMain.removeListener(SerakkiElectronApi.channels.engineClose, closeFn);
				for (const connectionId of connections.keys()) retireFn(connectionId);
			}),
	);
});
