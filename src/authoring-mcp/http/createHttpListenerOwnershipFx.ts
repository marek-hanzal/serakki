import { createMcpDiagnosticHandlerFx } from "./createMcpDiagnosticHandlerFx";
import { readArtworkPreviewFx } from "../fx/readArtworkPreviewFx";
import { readArtworkAtlasFx } from "../fx/readArtworkAtlasFx";
import { ArtworkAtlasInputSchema } from "../schema/ArtworkAtlasInputSchema";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import {
	localhostHostValidation,
	localhostOriginValidation,
	toNodeHandler,
} from "@modelcontextprotocol/node";
import { createMcpHandler, type McpHttpHandler } from "@modelcontextprotocol/server";
import { Effect } from "effect";

import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import type { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import type { RemoteHandler } from "../auth/createRemoteHandlerFx";
import type { McpStorage } from "../storage/McpStorage";
import { TunnelProvenanceHeader } from "../tunnel/TunnelProvenanceHeader";
import { createServerFx } from "../tool/createServerFx";

type NodeMcpHandler = (request: IncomingMessage, response: ServerResponse) => void;

interface HttpListenerOwnership {
	readonly ensureStartedFx: Effect.Effect<void, unknown, never>;
	readonly readMcpHandlerFn: () => NodeMcpHandler | undefined;
	readonly readArtworkImageHandlerFn: () => NodeMcpHandler | undefined;
	readonly setLocalEnabledFn: (enabled: boolean) => void;
	readonly setRemoteHandlerFn: (
		remote:
			| {
					readonly handler: RemoteHandler;
					readonly provenance: string;
					readonly origin: URL;
			  }
			| undefined,
	) => void;
	readonly closeFx: Effect.Effect<void, unknown, never>;
	readonly closeSyncFn: () => void;
}

export namespace createHttpListenerOwnershipFx {
	export interface Props {
		readonly writeMcpLogFx?: (
			record: createMcpDiagnosticHandlerFx.Record,
		) => Effect.Effect<void, unknown, never>;
		readonly editor: EditorProjectServiceOwnership;
		readonly boardCommandFx: (
			projectId: string,
			commands: BoardCommandSchema.Type["commands"],
		) => Effect.Effect<string, unknown, never>;
		readonly notifyProjectChangedFn: (projectId: string) => void;
		readonly storage: Pick<McpStorage, "readPortFx">;
		readonly readProjectContextFn: () => string | undefined;

		readonly runPromiseFn: <Value, Error>(
			effect: Effect.Effect<Value, Error, never>,
		) => Promise<Value>;
	}
}

const writeNotFoundFn = (response: ServerResponse) => {
	response.writeHead(404, {
		"content-type": "text/plain; charset=utf-8",
	});
	response.end("Not found");
};

const writeBadRequestFn = (response: ServerResponse) => {
	response.writeHead(400, {
		"content-type": "text/plain; charset=utf-8",
	});
	response.end("Bad request");
};

const artworkPreviewPath = /^\/artworks\/([^/]+)\/preview$/u;
const artworkAtlasPath = /^\/artworks\/atlas$/u;
const maxConcurrentArtworkPreviews = 2;

/** Owns the one physical loopback listener shared by local and Remote MCP routing. */
export const createHttpListenerOwnershipFx = Effect.fn("createHttpListenerOwnershipFx")(function* ({
	writeMcpLogFx,
	editor,
	boardCommandFx,
	notifyProjectChangedFn,
	storage,
	readProjectContextFn,
	runPromiseFn,
}: createHttpListenerOwnershipFx.Props) {
	let localEnabled = false;
	let server: Server | undefined;
	let mcpHandler: McpHttpHandler | undefined;
	let nodeHandlerFn: NodeMcpHandler | undefined;
	let artworkImageHandlerFn: NodeMcpHandler | undefined;
	let activeArtworkPreviews = 0;
	let remote:
		| {
				readonly handler: RemoteHandler;
				readonly provenance: string;
				readonly origin: URL;
		  }
		| undefined;
	const validateLocalHostFn = localhostHostValidation();
	const validateLocalOriginFn = localhostOriginValidation();
	const closeFx = Effect.tryPromise({
		try: async () => {
			const currentServer = server;
			const currentHandler = mcpHandler;
			server = undefined;
			mcpHandler = undefined;
			nodeHandlerFn = undefined;
			artworkImageHandlerFn = undefined;
			remote = undefined;
			localEnabled = false;
			await Promise.all([
				currentServer === undefined
					? Promise.resolve()
					: new Promise<void>((resolveFn, rejectFn) => {
							currentServer.close((error) =>
								error === undefined ? resolveFn() : rejectFn(error),
							);
							currentServer.closeAllConnections();
						}),
				currentHandler?.close() ?? Promise.resolve(),
			]);
		},
		catch: (cause) => cause,
	});
	const ensureStartedFx = Effect.gen(function* () {
		if (server !== undefined && nodeHandlerFn !== undefined) return;
		if (editor.type === "unavailable") return yield* Effect.fail(new Error(editor.message));
		const factory = yield* createServerFx({
			boardCommandFx,
			notifyProjectChangedFn,
			readProjectContextFn,
			readPreviewFx: (projectId, artworkId) =>
				readArtworkPreviewFx({
					repository: editor.repository,
					projectId,
					artworkId,
				}),
			readAtlasFx: (projectId, artworks) =>
				readArtworkAtlasFx({
					repository: editor.repository,
					projectId,
					artworks,
				}),
			readPreviewOriginFn: (requestInfo) => {
				if (requestInfo === undefined) return undefined;
				const origin = new URL(requestInfo.url);
				return remote !== undefined && origin.host === remote.origin.host
					? remote.origin.href
					: origin.origin;
			},
			repository: editor.repository,
			runPromiseFn,
		});
		const handler = createMcpHandler(factory.create);
		const observedHandler =
			writeMcpLogFx === undefined
				? handler
				: yield* createMcpDiagnosticHandlerFx({
						handler,
						writeMcpLogFx,
						readProjectContextFn,
						runPromiseFn,
					});
		const boundNodeHandlerFn = toNodeHandler(observedHandler, {
			onerror: (error) => console.error("Serakki editor MCP request failed.", error),
		});
		const boundArtworkImageHandlerFn: NodeMcpHandler = (request, response) => {
			void (async () => {
				let acquired = false;
				try {
					if ((request.url?.length ?? 0) > 8192) return writeBadRequestFn(response);
					const url = new URL(request.url ?? "/", "http://127.0.0.1");
					const previewMatch = artworkPreviewPath.exec(url.pathname);
					const atlasMatch = artworkAtlasPath.exec(url.pathname);
					if (request.method !== "GET" || (previewMatch === null && atlasMatch === null))
						return writeNotFoundFn(response);
					const projectId = readProjectContextFn();
					if (projectId === undefined) return writeNotFoundFn(response);
					let artworks: ArtworkAtlasInputSchema.Type["artworks"] | undefined;
					if (atlasMatch !== null) {
						try {
							const raw = url.searchParams.get("artworks");
							if (raw === null || url.searchParams.getAll("artworks").length !== 1)
								return writeBadRequestFn(response);
							const parsed = ArtworkAtlasInputSchema.parse({
								artworks: JSON.parse(raw),
							});
							artworks = parsed.artworks;
						} catch {
							return writeBadRequestFn(response);
						}
					}
					if (activeArtworkPreviews >= maxConcurrentArtworkPreviews) {
						response.writeHead(429, {
							"retry-after": "1",
						});
						return response.end();
					}
					activeArtworkPreviews += 1;
					acquired = true;
					const image = await runPromiseFn(
						artworks === undefined
							? readArtworkPreviewFx({
									repository: editor.repository,
									projectId,
									artworkId: decodeURIComponent(previewMatch![1]!),
								})
							: readArtworkAtlasFx({
									repository: editor.repository,
									projectId,
									artworks,
								}),
					);
					if (readProjectContextFn() !== projectId) return writeNotFoundFn(response);
					response.writeHead(200, {
						"content-type": "image/png",
						"content-length": image.bytes.byteLength,
						"cache-control": "private, no-store",
						"referrer-policy": "no-referrer",
						"x-content-type-options": "nosniff",
					});
					response.end(image.bytes);
				} catch {
					if (response.headersSent) response.destroy();
					else writeNotFoundFn(response);
				} finally {
					if (acquired) activeArtworkPreviews -= 1;
				}
			})();
		};
		const listener = createServer((request, response) => {
			let pathname: string;
			try {
				pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
			} catch {
				writeBadRequestFn(response);
				return;
			}
			const tunnelProvenance = request.headers[TunnelProvenanceHeader];
			if (tunnelProvenance !== undefined) {
				if (remote !== undefined && tunnelProvenance === remote.provenance)
					remote.handler.handleFn(request, response);
				else writeNotFoundFn(response);
				return;
			}
			if (pathname === "/editor/mcp") {
				if (!localEnabled) return writeNotFoundFn(response);
				if (
					!validateLocalHostFn(request, response) ||
					!validateLocalOriginFn(request, response)
				)
					return;
				void boundNodeHandlerFn(request, response);
				return;
			}
			if (artworkPreviewPath.test(pathname) || artworkAtlasPath.test(pathname)) {
				if (!localEnabled) return writeNotFoundFn(response);
				if (
					!validateLocalHostFn(request, response) ||
					!validateLocalOriginFn(request, response)
				)
					return;
				boundArtworkImageHandlerFn(request, response);
				return;
			}
			writeNotFoundFn(response);
		});
		const port = yield* storage.readPortFx;
		yield* Effect.callback<void, Error>((resumeFn) => {
			const onErrorFn = (cause: Error) => resumeFn(Effect.fail(cause));
			listener.once("error", onErrorFn);
			listener.listen(port, "127.0.0.1", () => {
				listener.removeListener("error", onErrorFn);
				resumeFn(Effect.void);
			});
			return Effect.sync(() => {
				try {
					listener.close();
				} catch {
					// A listener that never bound has nothing to close.
				}
			});
		}).pipe(
			Effect.tapError(() =>
				Effect.promise(() =>
					observedHandler
						.close()
						.catch((error) =>
							console.error("Serakki editor MCP handler could not close.", error),
						),
				),
			),
		);
		server = listener;
		mcpHandler = observedHandler;
		nodeHandlerFn = boundNodeHandlerFn;
		artworkImageHandlerFn = boundArtworkImageHandlerFn;
	});
	return {
		ensureStartedFx,
		readMcpHandlerFn: () => nodeHandlerFn,
		readArtworkImageHandlerFn: () => artworkImageHandlerFn,
		setLocalEnabledFn: (enabled) => {
			localEnabled = enabled;
		},
		setRemoteHandlerFn: (candidate) => {
			remote = candidate;
		},
		closeFx,
		closeSyncFn: () => {
			remote = undefined;
			localEnabled = false;
			try {
				server?.close();
				server?.closeAllConnections();
			} catch {
				// Process shutdown may race a failed listener bind.
			}
			server = undefined;
			void mcpHandler
				?.close()
				.catch((error) =>
					console.error("Serakki editor MCP handler could not close.", error),
				);
			mcpHandler = undefined;
			nodeHandlerFn = undefined;
			artworkImageHandlerFn = undefined;
		},
	} satisfies HttpListenerOwnership;
});
