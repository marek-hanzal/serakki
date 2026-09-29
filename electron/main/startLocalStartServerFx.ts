import { createServer, type RequestListener } from "node:http";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { app, session } from "electron";
import { Effect } from "effect";
import { ElectronMainError } from "./ElectronMainError";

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
		readonly packaged: boolean;
	}
}

/** The packaged Nitro middleware shares Electron main's Node runtime and HTTP lifecycle. */
export const startLocalStartServerFx = Effect.fn("startLocalStartServerFx")(
	({ argv, root, packaged }: startLocalStartServerFx.Props) =>
		Effect.tryPromise({
			try: async (): Promise<LocalStartServer> => {
				const portFlag = argv.indexOf("--port");
				const rawPort = portFlag < 0 ? String(defaultPort) : argv[portFlag + 1];
				const port = Number(rawPort);
				if (!Number.isInteger(port) || port < 1 || port > 65535) {
					throw new Error("--port must be an integer between 1 and 65535.");
				}
				const origin = `http://127.0.0.1:${port}`;
				const uiToken = randomBytes(32).toString("hex");
				const module: unknown = await import(
					pathToFileURL(join(root, "server/index.mjs")).href
				);
				if (
					typeof module !== "object" ||
					module === null ||
					!("middleware" in module) ||
					typeof module.middleware !== "function"
				)
					throw new Error("The packaged server middleware is unavailable.");
				const moduleMiddlewareFn = module.middleware;
				const middleware: RequestListener = (request, response) => {
					moduleMiddlewareFn(request, response);
				};
				const server = createServer((request, response) => {
					let pathname: string;
					try {
						pathname = new URL(request.url ?? "/", origin).pathname;
					} catch {
						response.writeHead(400).end();
						return;
					}
					const publicApi = pathname === "/api" || pathname.startsWith("/api/");
					const oauthMetadata =
						/^\/\.well-known\/oauth-(?:authorization-server|protected-resource)(?:\/|$)/u.test(
							pathname,
						);
					const localUi = request.headers.cookie
						?.split(";")
						.some((cookie) => cookie.trim() === `${uiCookieName}=${uiToken}`);
					if (!publicApi && !oauthMetadata && !localUi) {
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
								console.error("Serakki local server failed.", error);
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
					if (packaged)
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
		}),
);
