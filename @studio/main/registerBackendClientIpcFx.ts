import { ipcMain, type WebContents } from "electron";
import { Effect } from "effect";
import { z } from "zod";
import { SerakkiElectronApi } from "~studio-electron/contract/SerakkiElectronApi";
import { ElectronMainRuntime } from "~studio-electron/main/ElectronMainRuntime";
import type { TrustedRenderer } from "~studio-electron/main/security/TrustedRenderer";
import type { NativeClientAdmission } from "~studio-electron/main/security/NativeClientAdmission";
import type { BackendClients } from "~studio/application-backend/service/BackendClients";

/** Native process death ends the client lifetime; transient SSE reconnect only replaces its generation. */
export const registerBackendClientIpcFx = Effect.fn("registerBackendClientIpcFx")(
	({
		trustedRenderer,
		clients,
		releaseClientFn,
	}: {
		readonly trustedRenderer: TrustedRenderer;
		readonly clients: BackendClients;
		readonly releaseClientFn: (id: string) => Promise<void>;
	}) =>
		Effect.sync(() => {
			const bindings = new Map<
				WebContents,
				{
					readonly id: string;
					readonly releaseFn: () => void;
					readonly unbindFn: () => void;
				}
			>();
			ipcMain.handle(
				SerakkiElectronApi.channels.backendClientBind,
				async (event, candidate) => {
					await ElectronMainRuntime.runPromise(
						trustedRenderer.assertTrustedIpcSenderFx(event),
					);
					const id = z.uuid().parse(candidate);
					const sender = event.sender;
					const previous = bindings.get(sender);
					if (previous?.id === id) return;
					previous?.unbindFn();
					const onNavigationFn = (
						_event: Electron.Event,
						_url: string,
						isInPlace: boolean,
						isMainFrame: boolean,
					) => {
						if (isMainFrame && !isInPlace) releaseFn();
					};
					const releaseBindingFn = (retire: boolean) => {
						if (bindings.get(sender)?.releaseFn !== releaseFn) return;
						bindings.delete(sender);
						sender.removeListener("destroyed", releaseFn);
						sender.removeListener("render-process-gone", releaseFn);
						sender.removeListener("did-start-navigation", onNavigationFn);
						const client = clients.readFn(id);
						if (client !== undefined) clients.disconnectFn(client);
						const releaseFx = (clientId: string) =>
							Effect.tryPromise(() => releaseClientFn(clientId));
						void ElectronMainRuntime.runPromise(
							retire ? clients.retireFx(id, releaseFx) : releaseFx(id),
						).catch((cause) =>
							console.error(
								"Serakki could not release the renderer's resource grants.",
								cause,
							),
						);
					};
					const releaseFn = () => releaseBindingFn(true);
					bindings.set(sender, {
						id,
						releaseFn,
						unbindFn: () => releaseBindingFn(false),
					});
					sender.once("destroyed", releaseFn);
					sender.once("render-process-gone", releaseFn);
					sender.on("did-start-navigation", onNavigationFn);
				},
			);
			return {
				captureFn: (sender: WebContents): NativeClientAdmission => {
					const binding = bindings.get(sender);
					return {
						withActiveFx: <A, E, R>(operation: Effect.Effect<A, E, R>) =>
							Effect.suspend((): Effect.Effect<A, E | Error, R> => {
								if (binding === undefined)
									return Effect.fail(
										new Error("The native application session is unavailable."),
									);
								return clients
									.withActiveIdFx(
										binding.id,
										Effect.suspend(
											(): Effect.Effect<A, E | Error, R> =>
												bindings.get(sender) === binding
													? operation
													: Effect.fail(
															new Error(
																"The native application session was replaced.",
															),
														),
										),
									)
									.pipe(
										Effect.flatMap((result) =>
											result.type === "accepted"
												? Effect.succeed(result.value)
												: Effect.fail(
														new Error(
															"The native application session was replaced.",
														),
													),
										),
									);
							}),
					};
				},
			};
		}),
);
