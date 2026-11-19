import { join } from "node:path";
import { formatApplicationDiagnosticTextFn } from "~/application-diagnostics/fn/formatApplicationDiagnosticTextFn";
import type { redactDiagnosticPathsFn } from "~/application-diagnostics/fn/redactDiagnosticPathsFn";
import { toNodeHandler } from "srvx/node";
import type { ServerRequest } from "srvx";
import type {} from "~/application-backend/type/ServerRequestContext";
import { readLocalBackendFx } from "~/application-backend/fx/readLocalBackendFx";
import { createServer, type RequestListener } from "node:http";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { app, session } from "electron";
import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { ElectronMainError } from "./ElectronMainError";

const defaultPort = 32311;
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
		readonly pathRoots?: readonly redactDiagnosticPathsFn.Root[];
	}
}

/** The packaged standard Fetch entry shares Electron main's Node runtime and HTTP lifecycle. */
export const startLocalStartServerFx = Effect.fn("startLocalStartServerFx")(function* ({
	argv,
	root,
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

	const result = yield* Effect.tryPromise({
		try: async (): Promise<LocalStartServer> => {
			const module: unknown = await import(
				pathToFileURL(join(root, "server/index.mjs")).href
			);
			if (
				!isMatching(
					{
						default: {
							fetch: P.when((value) => typeof value === "function"),
						},
					},
					module,
				)
			)
				throw new Error("The packaged Fetch entry is unavailable.");
			const moduleFetchFn = module.default.fetch;
			const nodeHandlerFn = toNodeHandler(async (request: ServerRequest) => {
				// Nitro forwards the request itself, not Start's second-argument options.
				request.context = {
					...request.context,
					serverHost: {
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
			const server = createServer((request, response) => {
				let pathname: string;
				try {
					pathname = new URL(request.url ?? "/", origin).pathname;
				} catch {
					response.writeHead(400).end();
					return;
				}

				const publicApi = pathname === "/api/health";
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
				server.close();
				throw cause;
			}
			return {
				origin,
				port,
				closeFn: () => {
					server.closeAllConnections();
					server.close();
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
