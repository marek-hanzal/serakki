// long-file: 283 lines; one trusted-renderer policy: origin pinning, navigation and webview blocking, permissions, file-system grants, external links and IPC sender trust share the trusted origin and registered renderer.
import { shell } from "electron";
import { isAbsolute, relative, sep } from "node:path";
import type {
	Event,
	FileSystemAccessRestrictedDetails,
	IpcMainEvent,
	IpcMainInvokeEvent,
	WebContents,
	WebContentsWillFrameNavigateEventParams,
	WebContentsWillNavigateEventParams,
	WebContentsWillRedirectEventParams,
} from "electron";
import { Effect } from "effect";
import { ElectronMainError } from "../ElectronMainError";
import type { TrustedRenderer } from "./TrustedRenderer";

export namespace createTrustedRendererFx {
	export interface Props {
		readonly rendererUrl: string;
	}
}

export const createTrustedRendererFx = Effect.fn("createTrustedRendererFx")(
	(props: createTrustedRendererFx.Props) =>
		Effect.gen(function* () {
			return yield* Effect.try({
				try: (): TrustedRenderer => {
					const trustedOrigin = new URL(props.rendererUrl);
					if (
						// biome-ignore lint/plugin/review-long-condition: One origin admission rejects non-HTTP protocols and embedded credentials.
						(trustedOrigin.protocol !== "http:" &&
							trustedOrigin.protocol !== "https:") ||
						trustedOrigin.username !== "" ||
						trustedOrigin.password !== ""
					)
						throw new Error(
							"The Serakki renderer requires a credential-free HTTP origin.",
						);

					const trustedWebContents = new Map<number, WebContents>();
					const isTrustedUrlFn = (candidate: string) => {
						try {
							const parsed = new URL(candidate);
							if (parsed.username !== "" || parsed.password !== "") return false;
							return (
								(parsed.protocol === "http:" || parsed.protocol === "https:") &&
								parsed.origin === trustedOrigin.origin
							);
						} catch {
							return false;
						}
					};
					const isTrustedIpcSenderFn = (event: IpcMainEvent | IpcMainInvokeEvent) => {
						const expected = trustedWebContents.get(event.sender.id);
						const frame = event.senderFrame;
						return (
							expected === event.sender &&
							!event.sender.isDestroyed() &&
							frame !== null &&
							frame === event.sender.mainFrame &&
							isTrustedUrlFn(frame.url)
						);
					};
					const assertTrustedIpcSenderFx: TrustedRenderer["assertTrustedIpcSenderFx"] =
						Effect.fn("TrustedRenderer.assertTrustedIpcSenderFx")(function* (event) {
							if (isTrustedIpcSenderFn(event)) return;
							return yield* Effect.fail(
								new ElectronMainError({
									operation: "authorize privileged IPC from the Serakki renderer",
									cause: {
										senderId: event.sender.id,
										senderFrameUrl: event.senderFrame?.url ?? null,
									},
								}),
							);
						});
					const registerWindowFx: TrustedRenderer["registerWindowFx"] = Effect.fn(
						"TrustedRenderer.registerWindowFx",
					)((window) =>
						Effect.sync(() => {
							const { webContents } = window;
							const { session } = webContents;
							trustedWebContents.set(webContents.id, webContents);
							const fileSystemGrants = {
								readable: new Set<string>(),
								writable: new Set<string>(),
							};
							const isRegisteredRendererFn = () =>
								trustedWebContents.get(webContents.id) === webContents &&
								!webContents.isDestroyed() &&
								webContents.session === session &&
								isTrustedUrlFn(webContents.mainFrame.url);
							const clearFileSystemGrantsFn = () => {
								fileSystemGrants.readable.clear();
								fileSystemGrants.writable.clear();
							};
							const restrictFileSystemAccessFn = (
								_event: Event,
								details: FileSystemAccessRestrictedDetails,
								callbackFn: (action: "allow" | "deny" | "tryAgain") => void,
							) => {
								callbackFn(
									isRegisteredRendererFn() &&
										details.webContents === webContents &&
										details.frame === webContents.mainFrame &&
										isTrustedUrlFn(details.origin)
										? "tryAgain"
										: "deny",
								);
							};

							const preventUntrustedMainFrameNavigationFn = (
								event: Event<
									| WebContentsWillNavigateEventParams
									| WebContentsWillRedirectEventParams
								>,
							) => {
								if (!event.isMainFrame || !isTrustedUrlFn(event.url))
									event.preventDefault();
							};
							const preventSubframeOrUntrustedNavigationFn = (
								event: Event<WebContentsWillFrameNavigateEventParams>,
							) => {
								if (!event.isMainFrame || !isTrustedUrlFn(event.url))
									event.preventDefault();
							};
							const preventWebviewFn = (event: Event) => event.preventDefault();

							webContents.setWindowOpenHandler(({ url }) => {
								// Web links leave the app; no destination gets an Electron window.
								const destination = URL.parse(url);
								if (
									// biome-ignore lint/plugin/review-long-condition: External browser handoff requires a trusted sender, credential-free HTTP destination, and exclusion from the app origin.
									isTrustedUrlFn(webContents.mainFrame.url) &&
									destination !== null &&
									(destination.protocol === "https:" ||
										destination.protocol === "http:") &&
									destination.username === "" &&
									destination.password === "" &&
									!isTrustedUrlFn(destination.href)
								) {
									void shell
										.openExternal(destination.href)
										.catch((cause: unknown) => {
											console.error("Failed to open external browser", cause);
										});
								}
								return {
									action: "deny",
								};
							});
							webContents.on("will-navigate", preventUntrustedMainFrameNavigationFn);
							webContents.on("will-redirect", preventUntrustedMainFrameNavigationFn);
							webContents.on(
								"will-frame-navigate",
								preventSubframeOrUntrustedNavigationFn,
							);
							webContents.on("will-attach-webview", preventWebviewFn);
							webContents.on("did-navigate", clearFileSystemGrantsFn);
							session.on("file-system-access-restricted", restrictFileSystemAccessFn);
							session.setPermissionCheckHandler(
								(contents, permission, origin, details) => {
									if (permission !== "fileSystem" || !isRegisteredRendererFn())
										return false;
									if (contents !== null && contents !== webContents) return false;
									if (!isTrustedUrlFn(origin) || details.filePath === undefined)
										return false;
									if (!isAbsolute(details.filePath)) return false;
									const access = details.fileAccessType;
									if (access !== "readable" && access !== "writable")
										return false;
									// Chromium checks omit WebContents/frame identity; only a root admitted by
									// this document's trusted picker request may authorize that root or children.
									const filePath = details.filePath;
									return [
										...fileSystemGrants[access],
									].some((root) => {
										const child = relative(root, filePath);
										return (
											child === "" ||
											(child !== ".." &&
												!child.startsWith(`..${sep}`) &&
												!isAbsolute(child))
										);
									});
								},
							);
							session.setPermissionRequestHandler(
								(contents, permission, callbackFn, details) => {
									if (
										permission !== "fileSystem" ||
										contents !== webContents ||
										!isRegisteredRendererFn()
									) {
										callbackFn(false);
										return;
									}
									if (
										!details.isMainFrame ||
										!isTrustedUrlFn(details.requestingUrl)
									) {
										callbackFn(false);
										return;
									}
									if (
										!("filePath" in details) ||
										typeof details.filePath !== "string" ||
										!isAbsolute(details.filePath)
									) {
										callbackFn(false);
										return;
									}
									if (
										details.isDirectory !== true ||
										(details.fileAccessType !== "readable" &&
											details.fileAccessType !== "writable")
									) {
										callbackFn(false);
										return;
									}
									fileSystemGrants[details.fileAccessType].add(details.filePath);
									callbackFn(true);
								},
							);

							window.once("closed", () => {
								clearFileSystemGrantsFn();
								if (trustedWebContents.get(webContents.id) === webContents) {
									trustedWebContents.delete(webContents.id);
								}
								if (!webContents.isDestroyed()) {
									webContents.removeListener(
										"did-navigate",
										clearFileSystemGrantsFn,
									);
									webContents.removeListener(
										"will-navigate",
										preventUntrustedMainFrameNavigationFn,
									);
									webContents.removeListener(
										"will-redirect",
										preventUntrustedMainFrameNavigationFn,
									);
									webContents.removeListener(
										"will-frame-navigate",
										preventSubframeOrUntrustedNavigationFn,
									);
									webContents.removeListener(
										"will-attach-webview",
										preventWebviewFn,
									);
								}
								session.removeListener(
									"file-system-access-restricted",
									restrictFileSystemAccessFn,
								);
								session.setPermissionCheckHandler(null);
								session.setPermissionRequestHandler(null);
							});
						}),
					);

					return {
						rendererUrl: trustedOrigin.href,
						isTrustedUrlFn,
						isTrustedIpcSenderFn,
						assertTrustedIpcSenderFx,
						registerWindowFx,
					};
				},
				catch: (cause) => cause,
			});
		}).pipe(
			Effect.mapError(
				(cause) =>
					new ElectronMainError({
						operation: "configure the trusted Serakki renderer origin",
						cause,
					}),
			),
		),
);
