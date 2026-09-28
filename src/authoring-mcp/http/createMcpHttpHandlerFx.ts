import { createMcpDiagnosticHandlerFx } from "./createMcpDiagnosticHandlerFx";
import { readArtworkPreviewFx } from "../fx/readArtworkPreviewFx";
import { readArtworkAtlasFx } from "../fx/readArtworkAtlasFx";
import { ArtworkAtlasInputSchema } from "../schema/ArtworkAtlasInputSchema";
import type { IncomingMessage, ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import {
	localhostHostValidation,
	localhostOriginValidation,
	toNodeHandler,
} from "@modelcontextprotocol/node";
import { createMcpHandler, type McpHttpHandler } from "@modelcontextprotocol/server";
import { Effect } from "effect";

import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import type { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import type { BoardCommandBatchResult } from "~/editor-board/type/BoardCommandBatchResult";
import type { RemoteHandler } from "../auth/createRemoteHandlerFx";
import { createServerFx } from "../tool/createServerFx";

type NodeMcpHandler = (request: IncomingMessage, response: ServerResponse) => void;

interface McpHttpHandlerOwnership {
	readonly ensureStartedFx: Effect.Effect<void, unknown, never>;
	readonly handleRequestFn: (request: IncomingMessage, response: ServerResponse) => boolean;
	readonly readMcpHandlerFn: () => NodeMcpHandler | undefined;
	readonly readArtworkImageHandlerFn: () => NodeMcpHandler | undefined;
	readonly readBoardScreenshotHandlerFn: () => NodeMcpHandler | undefined;
	readonly clearBoardScreenshotsFn: () => void;
	readonly setLocalEnabledFn: (enabled: boolean) => void;
	readonly setOAuthHandlerFn: (handler: RemoteHandler) => void;
	readonly setRemoteHandlerFn: (
		remote:
			| {
					readonly handler: RemoteHandler;
					readonly origin: URL;
			  }
			| undefined,
	) => void;
	readonly closeFx: Effect.Effect<void, unknown, never>;
	readonly closeSyncFn: () => void;
}

export namespace createMcpHttpHandlerFx {
	export interface Props {
		readonly writeMcpLogFx?: (
			record: createMcpDiagnosticHandlerFx.Record,
		) => Effect.Effect<void, unknown, never>;
		readonly editor: EditorProjectServiceOwnership;
		readonly boardCommandFx: (
			projectId: string,
			commands: BoardCommandSchema.Type["commands"],
		) => Effect.Effect<BoardCommandBatchResult, unknown, never>;
		readonly notifyProjectChangedFn: (projectId: string) => void;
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

const artworkPreviewPath = /^\/api\/artworks\/([^/]+)\/preview$/u;
const artworkAtlasPath = /^\/api\/artworks\/atlas$/u;
const boardScreenshotPath = /^\/api\/board\/screenshots\/([A-Za-z0-9_-]{32})\.png$/u;
const oauthPath =
	/^(?:\/api\/oauth(?:\/|$)|\/\.well-known\/oauth-(?:authorization-server|protected-resource)(?:\/|$))/u;
const maxConcurrentArtworkPreviews = 2;
const maxStoredBoardScreenshots = 8;
const maxBoardScreenshotBytes = 16 * 1024 * 1024;
const pngSignature = Buffer.from([
	137,
	80,
	78,
	71,
	13,
	10,
	26,
	10,
]);

const writePngFn = (response: ServerResponse, bytes: Buffer) => {
	response.writeHead(200, {
		"content-type": "image/png",
		"content-length": bytes.byteLength,
		"cache-control": "private, no-store",
		"referrer-policy": "no-referrer",
		"x-content-type-options": "nosniff",
	});
	response.end(bytes);
};

/** Owns MCP request routing on the application's existing HTTP listener. */
export const createMcpHttpHandlerFx = Effect.fn("createMcpHttpHandlerFx")(function* ({
	writeMcpLogFx,
	editor,
	boardCommandFx,
	notifyProjectChangedFn,
	readProjectContextFn,
	runPromiseFn,
}: createMcpHttpHandlerFx.Props) {
	let localEnabled = false;
	let mcpHandler: McpHttpHandler | undefined;
	let nodeHandlerFn: NodeMcpHandler | undefined;
	let artworkImageHandlerFn: NodeMcpHandler | undefined;
	let boardScreenshotHandlerFn: NodeMcpHandler | undefined;
	let activeHandlerFn:
		| ((request: IncomingMessage, response: ServerResponse) => boolean)
		| undefined;
	let activeArtworkPreviews = 0;
	const boardScreenshots = new Map<
		string,
		{
			readonly projectId: string;
			readonly bytes: Buffer;
		}
	>();
	const storeBoardScreenshotFn = (projectId: string, dataUrl: string) => {
		if (readProjectContextFn() !== projectId)
			throw new Error("The Editor project changed before its screenshot was published.");
		if (dataUrl.length > maxBoardScreenshotBytes * 1.4 + 100)
			throw new Error("The Board screenshot exceeds the PNG byte limit.");
		const match = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/u.exec(dataUrl);
		if (match === null) throw new Error("The Board screenshot is not PNG data.");
		const bytes = Buffer.from(match[1]!, "base64");
		if (bytes.length > maxBoardScreenshotBytes || !bytes.subarray(0, 8).equals(pngSignature))
			throw new Error("The Board screenshot is not a bounded PNG.");
		const token = randomBytes(24).toString("base64url");
		if (boardScreenshots.size >= maxStoredBoardScreenshots)
			boardScreenshots.delete(boardScreenshots.keys().next().value!);
		boardScreenshots.set(token, {
			projectId,
			bytes,
		});
		return {
			token,
			bytes,
		};
	};
	let remote:
		| {
				readonly handler: RemoteHandler;
				readonly origin: URL;
		  }
		| undefined;
	let oauthHandler: RemoteHandler | undefined;
	const validateLocalHostFn = localhostHostValidation();
	const validateLocalOriginFn = localhostOriginValidation();
	const closeFx = Effect.tryPromise({
		try: async () => {
			const currentHandler = mcpHandler;
			mcpHandler = undefined;
			nodeHandlerFn = undefined;
			artworkImageHandlerFn = undefined;
			boardScreenshotHandlerFn = undefined;
			boardScreenshots.clear();
			activeHandlerFn = undefined;
			remote = undefined;
			oauthHandler = undefined;
			localEnabled = false;
			await (currentHandler?.close() ?? Promise.resolve());
		},
		catch: (cause) => cause,
	});
	const ensureStartedFx = Effect.gen(function* () {
		if (nodeHandlerFn !== undefined) return;
		if (editor.type === "unavailable") return yield* Effect.fail(new Error(editor.message));
		const factory = yield* createServerFx({
			boardCommandFx,
			writeDownloadDiagnosticFx:
				writeMcpLogFx === undefined
					? undefined
					: (body) =>
							writeMcpLogFx({
								level: "warning",
								message: "Editor MCP artwork download rejected",
								body,
							}),
			storeBoardScreenshotFn,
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
					writePngFn(response, image.bytes);
				} catch {
					if (response.headersSent) response.destroy();
					else writeNotFoundFn(response);
				} finally {
					if (acquired) activeArtworkPreviews -= 1;
				}
			})();
		};
		const boundBoardScreenshotHandlerFn: NodeMcpHandler = (request, response) => {
			const match = boardScreenshotPath.exec(
				new URL(request.url ?? "/", "http://127.0.0.1").pathname,
			);
			const snapshot = match === null ? undefined : boardScreenshots.get(match[1]!);
			if (
				request.method !== "GET" ||
				snapshot === undefined ||
				readProjectContextFn() !== snapshot.projectId
			)
				return writeNotFoundFn(response);
			writePngFn(response, snapshot.bytes);
		};
		const handleRequestFn = (request: IncomingMessage, response: ServerResponse) => {
			let pathname: string;
			try {
				pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
			} catch {
				writeBadRequestFn(response);
				return true;
			}
			if (
				remote !== undefined &&
				(pathname === "/api/mcp" ||
					artworkPreviewPath.test(pathname) ||
					artworkAtlasPath.test(pathname) ||
					boardScreenshotPath.test(pathname) ||
					oauthPath.test(pathname))
			) {
				remote.handler.handleFn(request, response);
				return true;
			}
			if (oauthPath.test(pathname)) {
				if (oauthHandler === undefined) writeNotFoundFn(response);
				else oauthHandler.handleFn(request, response);
				return true;
			}
			if (pathname === "/api/mcp") {
				if (!localEnabled) {
					writeNotFoundFn(response);
					return true;
				}
				if (
					!validateLocalHostFn(request, response) ||
					!validateLocalOriginFn(request, response)
				)
					return true;
				void boundNodeHandlerFn(request, response);
				return true;
			}
			if (artworkPreviewPath.test(pathname) || artworkAtlasPath.test(pathname)) {
				if (!localEnabled) {
					writeNotFoundFn(response);
					return true;
				}
				if (
					!validateLocalHostFn(request, response) ||
					!validateLocalOriginFn(request, response)
				)
					return true;
				boundArtworkImageHandlerFn(request, response);
				return true;
			}
			if (boardScreenshotPath.test(pathname)) {
				if (!localEnabled) {
					writeNotFoundFn(response);
					return true;
				}
				if (
					!validateLocalHostFn(request, response) ||
					!validateLocalOriginFn(request, response)
				)
					return true;
				boundBoardScreenshotHandlerFn(request, response);
				return true;
			}
			return false;
		};
		mcpHandler = observedHandler;
		nodeHandlerFn = boundNodeHandlerFn;
		artworkImageHandlerFn = boundArtworkImageHandlerFn;
		boardScreenshotHandlerFn = boundBoardScreenshotHandlerFn;
		activeHandlerFn = handleRequestFn;
	});
	return {
		ensureStartedFx,
		handleRequestFn: (request, response) => {
			if (activeHandlerFn !== undefined) return activeHandlerFn(request, response);
			if (oauthHandler !== undefined) {
				try {
					const pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
					if (oauthPath.test(pathname)) {
						oauthHandler.handleFn(request, response);
						return true;
					}
				} catch {
					writeBadRequestFn(response);
					return true;
				}
			}
			return false;
		},
		readMcpHandlerFn: () => nodeHandlerFn,
		readArtworkImageHandlerFn: () => artworkImageHandlerFn,
		readBoardScreenshotHandlerFn: () => boardScreenshotHandlerFn,
		clearBoardScreenshotsFn: () => boardScreenshots.clear(),
		setLocalEnabledFn: (enabled) => {
			localEnabled = enabled;
		},
		setOAuthHandlerFn: (handler) => {
			oauthHandler = handler;
		},
		setRemoteHandlerFn: (candidate) => {
			remote = candidate;
		},
		closeFx,
		closeSyncFn: () => {
			remote = undefined;
			oauthHandler = undefined;
			localEnabled = false;
			activeHandlerFn = undefined;
			void mcpHandler
				?.close()
				.catch((error) =>
					console.error("Serakki editor MCP handler could not close.", error),
				);
			mcpHandler = undefined;
			nodeHandlerFn = undefined;
			artworkImageHandlerFn = undefined;
			boardScreenshotHandlerFn = undefined;
			boardScreenshots.clear();
		},
	} satisfies McpHttpHandlerOwnership;
});
