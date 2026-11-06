import { formatApplicationDiagnosticTextFn } from "~/application-diagnostics/fn/formatApplicationDiagnosticTextFn";
import type { redactDiagnosticPathsFn } from "~/application-diagnostics/fn/redactDiagnosticPathsFn";
import { toNodeHandler } from "srvx/node";
import type { ServerRequest } from "srvx";
import type {} from "~/application-backend/type/ServerRequestContext";
import { installLocalServerAdmissionFx } from "~/application-backend/fx/installLocalServerAdmissionFx";
import { readLocalBackendFx } from "~/application-backend/fx/readLocalBackendFx";
import { createServer, type RequestListener } from "node:http";
import { randomBytes } from "node:crypto";
import { unlinkSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { app, session } from "electron";
import { Effect } from "effect";
import { ElectronMainError } from "./ElectronMainError";
import type { LocalServerAdmission } from "~/application-backend/service/LocalServerAdmission";

const defaultPort = 32310;
const uiCookieName = "serakki_local_ui";

export interface LocalStartServer {
	readonly origin: string;
	readonly port: number;
	readonly closeFn: () => void;
}

export namespace startLocalStartServerFx {
	export interface Props {
		readonly argv: readonly string[];
		readonly root: string;
		readonly runtimeMetadataPath: string;
		readonly pathRoots?: readonly redactDiagnosticPathsFn.Root[];
		readonly cliImport?: Omit<LocalServerAdmission, "token">;
	}
}

/** The packaged standard Fetch entry shares Electron main's Node runtime and HTTP lifecycle. */
export const startLocalStartServerFx = Effect.fn("startLocalStartServerFx")(function* ({
	argv,
	root,
	runtimeMetadataPath,
	cliImport,
	pathRoots,
}: startLocalStartServerFx.Props) {
	const portFlag = argv.indexOf("--port");
	const rawPort = portFlag < 0 ? String(defaultPort) : argv[portFlag + 1];
	const port = Number(rawPort);
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		return yield* Effect.fail(
			new ElectronMainError({
				operation: "start the local Serakki server",
				cause: new Error("--port must be an integer between 1 and 65535."),
			}),
		);
	}
	const origin = `http://127.0.0.1:${port}`;
	const uiToken = randomBytes(32).toString("hex");
	const apiToken = randomBytes(32).toString("hex");
	let runtimeMetadataPublished = false;

	const result = yield* Effect.tryPromise({
		try: async (): Promise<LocalStartServer> => {
			const module: unknown = await import(
				pathToFileURL(join(root, "server/index.mjs")).href
			);
			if (
				// biome-ignore lint/plugin/review-long-condition: The packaged module and its default export must both be objects before the Fetch entry can be read.
				typeof module !== "object" ||
				module === null ||
				!("default" in module) ||
				typeof module.default !== "object" ||
				module.default === null ||
				!("fetch" in module.default) ||
				typeof module.default.fetch !== "function"
			)
				throw new Error("The packaged Fetch entry is unavailable.");
			const moduleFetchFn = module.default.fetch;
			const nodeHandlerFn = toNodeHandler(async (request: ServerRequest) => {
				// Nitro forwards the request itself, not Start's second-argument options.
				request.context = {
					...request.context,
					serverHost: {
						type: "local",
						local: Effect.runSync(readLocalBackendFx),
					},
				};
				const response: unknown = await moduleFetchFn(request);
				if (!(response instanceof Response))
					throw new Error("The packaged Fetch entry returned no Response.");
				return response;
			});
			// srvx returns an HTTP1/HTTP2 handler union; this listener is an HTTP1 createServer.
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: concrete Node HTTP1 adapter boundary, never an HTTP2 listener
			const middleware = nodeHandlerFn as RequestListener;
			const uninstallAdmissionFn = Effect.runSync(
				installLocalServerAdmissionFx({
					token: apiToken,
					importFn: cliImport?.importFn,
					replaceArtworkFn: cliImport?.replaceArtworkFn,
				}),
			);
			const server = createServer((request, response) => {
				let pathname: string;
				try {
					pathname = new URL(request.url ?? "/", origin).pathname;
				} catch {
					response.writeHead(400).end();
					return;
				}

				const publicApi =
					pathname === "/api/health" ||
					pathname === "/api/studio/cli-import" ||
					pathname === "/api/mcp" ||
					pathname === "/api/mcp/status" ||
					/^\/api\/artworks\/[^/]+\/preview$/u.test(pathname) ||
					pathname === "/api/artworks/atlas" ||
					/^\/api\/board\/screenshots\/[A-Za-z0-9_-]{32}\.png$/u.test(pathname);
				const localUi = request.headers.cookie
					?.split(";")
					.some((cookie) => cookie.trim() === `${uiCookieName}=${uiToken}`);

				if (
					!publicApi &&
					request.headers.origin !== undefined &&
					request.headers.origin !== origin
				) {
					response.writeHead(404).end();
					return;
				}
				if (!publicApi && !localUi) {
					response.writeHead(404).end();
					return;
				}

				middleware(request, response);
			});
			try {
				await new Promise<void>((resolveFn, rejectFn) => {
					const onStartupErrorFn = (error: Error) => rejectFn(error);
					server.once("error", onStartupErrorFn);
					server.listen(port, "127.0.0.1", () => {
						server.off("error", onStartupErrorFn);
						server.on("error", (error) => {
							console.error(
								"Serakki local server failed.",
								formatApplicationDiagnosticTextFn({
									value: error,
									pathRoots,
								}),
							);
							app.exit(1);
						});
						resolveFn();
					});
				});
			} catch (cause) {
				uninstallAdmissionFn();
				server.close();
				throw cause;
			}
			try {
				await session.defaultSession.cookies.set({
					url: origin,
					name: uiCookieName,
					value: uiToken,
					httpOnly: true,
					sameSite: "strict",
				});
			} catch (cause) {
				uninstallAdmissionFn();
				server.close();
				throw cause;
			}
			try {
				await mkdir(dirname(runtimeMetadataPath), {
					recursive: true,
				});
				await writeFile(
					runtimeMetadataPath,
					JSON.stringify({
						port,
						pid: process.pid,
						token: apiToken,
					}),
					{
						mode: 0o600,
					},
				);
				runtimeMetadataPublished = true;
			} catch (cause) {
				// Studio discovery cannot make gameplay depend on writable Studio storage.
				console.error(
					"Serakki Studio runtime metadata could not be published.",
					formatApplicationDiagnosticTextFn({
						value: cause,
						pathRoots,
					}),
				);
			}
			return {
				origin,
				port,
				closeFn: () => {
					uninstallAdmissionFn();
					server.closeAllConnections();
					server.close();
					if (!runtimeMetadataPublished) return;
					try {
						unlinkSync(runtimeMetadataPath);
					} catch (cause) {
						if (
							typeof cause !== "object" ||
							cause === null ||
							!("code" in cause) ||
							cause.code !== "ENOENT"
						)
							console.error(
								"Serakki Studio runtime metadata cleanup failed.",
								formatApplicationDiagnosticTextFn({
									value: cause,
									pathRoots,
								}),
							);
					}
				},
			};
		},
		catch: (cause) =>
			new ElectronMainError({
				operation: "start the local Serakki server",
				cause,
			}),
	});
	return result;
});
