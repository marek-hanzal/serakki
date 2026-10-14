import { createServer, type RequestListener } from "node:http";
import { randomBytes } from "node:crypto";
import { unlinkSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { app, session } from "electron";
import { Effect } from "effect";
import { ElectronMainError } from "./ElectronMainError";
import {
	EditorCliImportSchema,
	type EditorCliImportResultSchema,
} from "~/resource-authoring/schema/EditorCliImportSchema";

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
		readonly runtimeMetadataPath: string;
		readonly cliImport?: {
			readonly importFn: (
				request: EditorCliImportSchema.Type,
			) => Promise<EditorCliImportResultSchema.Type>;
		};
	}
}

/** The packaged Nitro middleware shares Electron main's Node runtime and HTTP lifecycle. */
export const startLocalStartServerFx = Effect.fn("startLocalStartServerFx")(function* ({
	argv,
	root,
	packaged,
	runtimeMetadataPath,
	cliImport,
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
				if (pathname === "/api/editor/cli-import") {
					if (
						cliImport === undefined ||
						request.method !== "POST" ||
						request.headers.origin !== undefined ||
						request.headers.authorization !== `Bearer ${apiToken}`
					) {
						response.writeHead(404).end();
						return;
					}
					// This authenticated native callback carries paths, never media bodies.
					void (async () => {
						const chunks: Buffer[] = [];
						let size = 0;
						for await (const chunk of request) {
							const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
							size += bytes.length;
							if (size > 1024 * 1024) {
								response.writeHead(413).end("Import request is too large.");
								return;
							}
							chunks.push(bytes);
						}
						const parsed = EditorCliImportSchema.safeParse(
							JSON.parse(Buffer.concat(chunks).toString("utf8")),
						);
						if (!parsed.success) {
							response.writeHead(400).end("Invalid import request.");
							return;
						}
						const result = await cliImport.importFn(parsed.data);
						response
							.writeHead(200, {
								"content-type": "application/json",
							})
							.end(JSON.stringify(result));
					})().catch((cause) => {
						response
							.writeHead(500)
							.end(cause instanceof Error ? cause.message : "Editor import failed.");
					});
					return;
				}
				const publicApi =
					pathname === "/api/health" ||
					pathname === "/api/mcp" ||
					pathname === "/api/mcp/status" ||
					/^\/api\/artworks\/[^/]+\/preview$/u.test(pathname) ||
					pathname === "/api/artworks/atlas" ||
					/^\/api\/board\/screenshots\/[A-Za-z0-9_-]{32}\.png$/u.test(pathname) ||
					pathname.startsWith("/api/oauth/");
				const oauthMetadata =
					/^\/\.well-known\/oauth-(?:authorization-server|protected-resource)(?:\/|$)/u.test(
						pathname,
					);
				const localUi = request.headers.cookie
					?.split(";")
					.some((cookie) => cookie.trim() === `${uiCookieName}=${uiToken}`);
				const browserNavigation =
					request.method === "GET" &&
					request.headers["sec-fetch-mode"] === "navigate" &&
					request.headers["sec-fetch-dest"] === "document" &&
					!pathname.startsWith("/api/") &&
					request.headers.host === new URL(origin).host;
				if (
					!publicApi &&
					!oauthMetadata &&
					request.headers.origin !== undefined &&
					request.headers.origin !== origin
				) {
					response.writeHead(404).end();
					return;
				}
				if (!publicApi && !oauthMetadata && !localUi && !browserNavigation) {
					response.writeHead(404).end();
					return;
				}
				if (browserNavigation && !localUi)
					response.setHeader(
						"Set-Cookie",
						`${uiCookieName}=${uiToken}; Path=/; HttpOnly; SameSite=Strict`,
					);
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
				// Editor discovery cannot make gameplay depend on writable Editor storage.
				console.error("Serakki Editor runtime metadata could not be published.", cause);
			}
			return {
				origin,
				port,
				closeFn: () => {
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
							console.error("Serakki Editor runtime metadata cleanup failed.", cause);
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
