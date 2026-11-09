import { app, ipcMain, utilityProcess, type IpcMainEvent, type WebContents } from "electron";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import { SerakkiElectronApi } from "../contract/SerakkiElectronApi";
import type { TrustedRenderer } from "./security/TrustedRenderer";

const maxShadowsPerRenderer = 4;
const entry = fileURLToPath(new URL("./rust-shadow.js", import.meta.url));

export const readRustShadowBindingFn = () =>
	app.isPackaged
		? join(process.resourcesPath, "engine", "serakki-engine.node")
		: process.env.SERAKKI_RUST_SHADOW_BINDING;

/** Main brokers one port and owns process retirement. Engine traffic never returns here. */
export const registerRustShadowIpcFx = Effect.fn("registerRustShadowIpcFx")(function* (
	trustedRenderer: TrustedRenderer,
) {
	const active = new Map<WebContents, Set<() => void>>();
	const onConnectFn = (event: IpcMainEvent) => {
		const [port, lifetime] = event.ports;
		const owner = event.sender;
		const binding = readRustShadowBindingFn();
		const shadows = active.get(owner) ?? new Set<() => void>();
		if (
			event.ports.length !== 2 ||
			binding === undefined ||
			!trustedRenderer.isTrustedIpcSenderFn(event) ||
			shadows.size >= maxShadowsPerRenderer
		) {
			for (const port of event.ports) port.close();
			return;
		}
		try {
			const child = utilityProcess.fork(
				entry,
				[
					binding,
				],
				{
					serviceName: "Serakki Rust Shadow",
				},
			);
			let retired = false;
			const releaseFn = () => {
				if (retired) return;
				retired = true;
				owner.removeListener("destroyed", retireFn);
				owner.removeListener("render-process-gone", retireFn);
				owner.removeListener("did-start-navigation", onNavigationFn);
				port.close();
				lifetime.close();
			};
			const retireFn = () => {
				if (retired) return;
				releaseFn();
				child.kill();
			};
			const onNavigationFn = (
				event: Electron.Event<Electron.WebContentsDidStartNavigationEventParams>,
			) => {
				if (event.isMainFrame && !event.isSameDocument) retireFn();
			};
			active.set(owner, shadows);
			shadows.add(retireFn);
			owner.once("destroyed", retireFn);
			owner.once("render-process-gone", retireFn);
			owner.on("did-start-navigation", onNavigationFn);
			lifetime.once("close", retireFn);
			lifetime.start();
			child.on("error", retireFn);
			child.once("exit", () => {
				releaseFn();
				shadows.delete(retireFn);
				if (shadows.size === 0) active.delete(owner);
			});
			child.once("spawn", () => {
				// Retirement can precede PID assignment.
				if (retired) {
					child.kill();
					return;
				}
				try {
					child.postMessage(null, [
						port,
					]);
				} catch {
					retireFn();
				}
			});
		} catch {
			port.close();
			lifetime.close();
		}
	};
	yield* Effect.acquireRelease(
		Effect.sync(() => ipcMain.on(SerakkiElectronApi.channels.rustShadowConnect, onConnectFn)),
		() =>
			Effect.sync(() => {
				ipcMain.removeListener(SerakkiElectronApi.channels.rustShadowConnect, onConnectFn);
				for (const shadows of active.values()) for (const retireFn of shadows) retireFn();
			}),
	);
});
