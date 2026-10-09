import type { ProjectRefreshResultSchema } from "~/authoring-mcp/schema/ProjectRefreshResultSchema";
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
import { match } from "ts-pattern";

import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import type { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import type { BoardCommandBatchResultSchema } from "~/editor-board/schema/BoardCommandBatchResultSchema";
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
		readonly refreshProjectFx?: (
			projectId: string,
		) => Effect.Effect<ProjectRefreshResultSchema.Type, unknown, never>;
		readonly boardCommandFx: (
			projectId: string,
			commands: BoardCommandSchema.Type["commands"],
		) => Effect.Effect<BoardCommandBatchResultSchema.Type, unknown, never>;
		readonly notifyProjectChangedFn: (projectId: string) => void;
		readonly readProjectContextFn: () => string | undefined;

		readonly runPromiseFn: <Value, Error>(
			effect: Effect.Effect<Value, Error, never>,
			options?: {
				readonly signal: AbortSignal;
			},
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

type McpRoute = "mcp" | "artwork" | "board-screenshot" | "oauth";

const readMcpRouteFn = (pathname: string): McpRoute | undefined => {
	if (pathname === "/api/mcp") return "mcp";
	if (artworkPreviewPath.test(pathname) || artworkAtlasPath.test(pathname)) return "artwork";
	if (boardScreenshotPath.test(pathname)) return "board-screenshot";
	if (oauthPath.test(pathname)) return "oauth";
	return undefined;
};

type ArtworkImageRoute =
	| {
			readonly kind: "bad-request";
	  }
	| {
			readonly kind: "not-found";
	  }
	| {
			readonly kind: "preview";
			readonly encodedId: string;
	  }
	| {
			readonly kind: "atlas";
			readonly url: URL;
	  };

const readArtworkImageRouteFn = (request: IncomingMessage): ArtworkImageRoute => {
	if ((request.url?.length ?? 0) > 8192)
		return {
			kind: "bad-request",
		};
	try {
		const url = new URL(request.url ?? "/", "http://127.0.0.1");
		if (request.method !== "GET")
			return {
				kind: "not-found",
			};
		const previewMatch = artworkPreviewPath.exec(url.pathname);
		if (previewMatch !== null)
			return {
				kind: "preview",
				encodedId: previewMatch[1]!,
			};
		if (artworkAtlasPath.test(url.pathname))
			return {
				kind: "atlas",
				url,
			};
		return {
			kind: "not-found",
		};
	} catch {
		return {
			kind: "not-found",
		};
	}
};

const readArtworkAtlasInputFn = (
	url: URL,
):
	| {
			readonly kind: "bad-request";
	  }
	| {
			readonly kind: "atlas";
			readonly artworks: ArtworkAtlasInputSchema.Type["artworks"];
	  } => {
	const raw = url.searchParams.get("artworks");
	if (raw === null || url.searchParams.getAll("artworks").length !== 1)
		return {
			kind: "bad-request",
		};
	try {
		return {
			kind: "atlas",
			artworks: ArtworkAtlasInputSchema.parse({
				artworks: JSON.parse(raw),
			}).artworks,
		};
	} catch {
		return {
			kind: "bad-request",
		};
	}
};

/** Owns MCP request routing on the application's existing HTTP listener. */
export const createMcpHttpHandlerFx = Effect.fn("createMcpHttpHandlerFx")(function* ({
	writeMcpLogFx,
	editor,
	boardCommandFx,
	refreshProjectFx,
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
			refreshProjectFx,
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
		const sdkNodeHandlerFn = toNodeHandler(observedHandler, {
			onerror: (error) => console.error("Serakki editor MCP request failed.", error),
		});
		const boundNodeHandlerFn: NodeMcpHandler = (request, response) => {
			// The Node/Fetch bridge can close the response while the SDK awaits a tool.
			// Own the adapter promise for both local and OAuth-protected requests.
			void sdkNodeHandlerFn(request, response).catch((error) => {
				if (response.destroyed) return;
				console.error("Serakki editor MCP response failed.", error);
				response.destroy();
			});
		};
		const boundArtworkImageHandlerFn: NodeMcpHandler = (request, response) => {
			const route = readArtworkImageRouteFn(request);
			if (route.kind === "bad-request") return writeBadRequestFn(response);
			if (route.kind === "not-found") return writeNotFoundFn(response);
			const projectId = readProjectContextFn();
			if (projectId === undefined) return writeNotFoundFn(response);
			const imageRequest =
				route.kind === "atlas" ? readArtworkAtlasInputFn(route.url) : route;
			if (imageRequest.kind === "bad-request") return writeBadRequestFn(response);
			if (activeArtworkPreviews >= maxConcurrentArtworkPreviews) {
				response.writeHead(429, {
					"retry-after": "1",
				});
				return response.end();
			}
			activeArtworkPreviews += 1;
			void (async () => {
				try {
					const image = await runPromiseFn(
						imageRequest.kind === "preview"
							? readArtworkPreviewFx({
									repository: editor.repository,
									projectId,
									artworkId: decodeURIComponent(imageRequest.encodedId),
								})
							: readArtworkAtlasFx({
									repository: editor.repository,
									projectId,
									artworks: imageRequest.artworks,
								}),
					);
					if (readProjectContextFn() !== projectId) return writeNotFoundFn(response);
					writePngFn(response, image.bytes);
				} catch {
					if (response.headersSent) response.destroy();
					else writeNotFoundFn(response);
				} finally {
					activeArtworkPreviews -= 1;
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
			const route = readMcpRouteFn(pathname);
			if (route === undefined) return false;
			if (remote !== undefined) {
				remote.handler.handleFn(request, response);
				return true;
			}
			if (route === "oauth") {
				if (oauthHandler === undefined) writeNotFoundFn(response);
				else oauthHandler.handleFn(request, response);
				return true;
			}
			if (!localEnabled) {
				writeNotFoundFn(response);
				return true;
			}
			if (
				!validateLocalHostFn(request, response) ||
				!validateLocalOriginFn(request, response)
			)
				return true;
			match(route)
				.with("mcp", () => void boundNodeHandlerFn(request, response))
				.with("artwork", () => boundArtworkImageHandlerFn(request, response))
				.with("board-screenshot", () => boundBoardScreenshotHandlerFn(request, response))
				.exhaustive();
			return true;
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
