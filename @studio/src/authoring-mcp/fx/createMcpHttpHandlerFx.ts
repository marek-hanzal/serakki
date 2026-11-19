import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { readArtworkDownloadPinFn } from "~studio/authoring-mcp/fn/readArtworkDownloadPinFn";
import type { StudioMcpProjectExecution } from "~studio/authoring-mcp/type/StudioMcpProjectExecution";
import type { StudioMcpRunPromiseFn } from "~studio/authoring-mcp/type/StudioMcpRunPromiseFn";
import { createMcpDiagnosticHandlerFx } from "~studio/authoring-mcp/fx/createMcpDiagnosticHandlerFx";
import { readArtworkPreviewFx } from "~studio/authoring-mcp/fx/readArtworkPreviewFx";
import { readArtworkAtlasFx } from "~studio/authoring-mcp/fx/readArtworkAtlasFx";
import { ArtworkAtlasInputSchema } from "~studio/authoring-mcp/schema/ArtworkAtlasInputSchema";
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { toNodeHandler } from "srvx/node";
import { BodyTooLargeError, createBodyTooLargeError } from "srvx/body-limit";
import { createMcpHandler, type McpHttpHandler } from "@modelcontextprotocol/server";
import { McpInputLimits } from "~studio/authoring-mcp/constant/McpInputLimits";
import { Effect } from "effect";
import { match, P } from "ts-pattern";
import type { StudioMcpStatusSchema } from "~studio/authoring-mcp/schema/StudioMcpStatusSchema";

import type { StudioProjectServiceOwnership } from "~studio/project-authoring/service/StudioProjectServiceOwnership";
import type { createMcpEvidenceFx } from "~studio/authoring-mcp/fx/createMcpEvidenceFx";
import { createServerFx } from "~studio/authoring-mcp/fx/createServerFx";
import { EngineImage } from "~/engine-worker/service/EngineImage";

type NodeMcpHandler = (request: IncomingMessage, response: ServerResponse) => void;

interface McpHttpHandlerOwnership {
	readonly ensureStartedFx: Effect.Effect<void, unknown, never>;
	readonly handleRequestFn: (request: IncomingMessage, response: ServerResponse) => boolean;
	readonly clearBoardScreenshotsFn: () => void;
	readonly closeFx: Effect.Effect<void, unknown, never>;
	readonly closeSyncFn: () => void;
}

export namespace createMcpHttpHandlerFx {
	export interface Props extends StudioMcpProjectExecution {
		readonly writeMcpLogFx?: (
			record: createMcpDiagnosticHandlerFx.Record,
		) => Effect.Effect<void, unknown, never>;
		readonly studio: StudioProjectServiceOwnership;
		readonly notifyProjectChangedFn: (projectId: string) => void;
		readonly readProjectContextFn: () => string | undefined;
		readonly readProjectContextEpochFn: () => number;
		readonly registerBuildEvidenceFx: createMcpEvidenceFx.Output["registerFx"];
		readonly readLocalStatusFn: () => StudioMcpStatusSchema.Type;

		readonly runPromiseFn: StudioMcpRunPromiseFn;
	}
}

const writeNotFoundFn = (response: ServerResponse) => {
	response.writeHead(404, {
		"content-type": "text/plain; charset=utf-8",
	});
	response.end("Not found");
};

const writeJsonFn = (response: ServerResponse, status: number, body: unknown) => {
	response.writeHead(status, {
		"content-type": "application/json; charset=utf-8",
		"cache-control": "no-store",
	});
	response.end(JSON.stringify(body));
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

type McpRoute = "mcp" | "artwork" | "board-screenshot";

const readMcpRouteFn = (pathname: string): McpRoute | undefined => {
	if (pathname === "/api/mcp") return "mcp";
	if (artworkPreviewPath.test(pathname) || artworkAtlasPath.test(pathname)) return "artwork";
	if (boardScreenshotPath.test(pathname)) return "board-screenshot";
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
			readonly url: URL;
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
				url,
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
	studio,
	boardCommandFx,
	refreshProjectFx,
	notifyProjectChangedFn,
	readProjectContextFn,
	readProjectContextEpochFn,
	registerBuildEvidenceFx,
	readLocalStatusFn,
	runPromiseFn,
}: createMcpHttpHandlerFx.Props) {
	const image = yield* EngineImage;
	let mcpHandler: McpHttpHandler | undefined;
	let closeSqlFx: Effect.Effect<void> = Effect.void;
	let closeSqlSyncFn: (() => void) | undefined;
	let nodeHandlerFn: NodeMcpHandler | undefined;
	let artworkImageHandlerFn: NodeMcpHandler | undefined;
	let boardScreenshotHandlerFn: NodeMcpHandler | undefined;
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
			throw new Error("The Studio project changed before its screenshot was published.");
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
	const readLocalConnectionFn = () => {
		if (studio.type === "unavailable")
			return {
				status: "unavailable",
				code: "STUDIO_STORAGE_UNAVAILABLE",
				message: "Studio project storage is unavailable.",
				action: "Check application diagnostics and restore Studio storage before enabling MCP.",
			};
		const status = readLocalStatusFn();
		if (status.type === "unavailable")
			return {
				status: "unavailable",
				code: "MCP_INITIALIZATION_FAILED",
				message: "The local MCP handler could not initialize.",
				action: "Check application diagnostics, then retry Local MCP in Studio > MCP.",
			};
		if (status.type === "ready" && nodeHandlerFn !== undefined)
			return {
				status: "ready",
				code: "MCP_READY",
				message: "Local MCP is ready.",
				action: "Connect to /api/mcp; open a Studio project to use project tools.",
			};
		return {
			status: "disabled",
			code: "MCP_DISABLED",
			message: "Local MCP is disabled.",
			action: "Enable Local MCP in Studio > MCP.",
		};
	};

	const closeFx = Effect.tryPromise({
		try: async () => {
			const currentHandler = mcpHandler;
			mcpHandler = undefined;
			nodeHandlerFn = undefined;
			artworkImageHandlerFn = undefined;
			boardScreenshotHandlerFn = undefined;
			boardScreenshots.clear();
			await (currentHandler?.close() ?? Promise.resolve());
		},
		catch: (cause) => cause,
	}).pipe(Effect.ensuring(Effect.suspend(() => closeSqlFx)));
	const ensureStartedFx = Effect.gen(function* () {
		if (nodeHandlerFn !== undefined) return;
		if (studio.type === "unavailable") return yield* Effect.fail(new Error(studio.message));
		const factory = yield* createServerFx({
			boardCommandFx,
			refreshProjectFx,
			writeDownloadDiagnosticFx:
				writeMcpLogFx === undefined
					? undefined
					: (body) =>
							writeMcpLogFx({
								level: "warning",
								message: "Studio MCP artwork download rejected",
								body,
							}),
			storeBoardScreenshotFn,
			notifyProjectChangedFn,
			readProjectContextFn,
			readProjectContextEpochFn,
			registerBuildEvidenceFx,
			readPreviewFx: (projectId, artworkId) =>
				readArtworkPreviewFx({
					repository: studio.repository,
					projectId,
					artworkId,
				}),
			readAtlasFx: (projectId, artworks) =>
				readArtworkAtlasFx({
					repository: studio.repository,
					projectId,
					artworks,
				}),
			readPreviewOriginFn: (requestInfo) => {
				if (requestInfo === undefined) return undefined;
				const origin = new URL(requestInfo.url);
				const host =
					requestInfo.headers.get("x-forwarded-host")?.split(",").at(-1)?.trim() ??
					origin.host;
				const protocol =
					requestInfo.headers.get("x-forwarded-proto")?.split(",").at(-1)?.trim() ??
					origin.protocol.slice(0, -1);
				return new URL(`${protocol}://${host}`).origin;
			},
			repository: studio.repository,
			runPromiseFn,
		}).pipe(Effect.provideService(EngineImage, image));
		const handler = createMcpHandler(factory.create, {
			maxRequestBodySize: McpInputLimits.requestBodyBytes,
		});
		closeSqlFx = factory.closeSqlFx;
		closeSqlSyncFn = factory.closeSqlSyncFn;
		const observedHandler =
			writeMcpLogFx === undefined
				? handler
				: yield* createMcpDiagnosticHandlerFx({
						handler,
						writeMcpLogFx,
						readProjectContextFn,
						runPromiseFn,
					});
		const srvxNodeHandlerFn = toNodeHandler(
			async (request) => {
				try {
					const signal = request.signal;
					const hasBody = request.method !== "GET" && request.method !== "HEAD";
					if (
						hasBody &&
						Number(request.headers.get("content-length")) >
							McpInputLimits.requestBodyBytes
					)
						throw createBodyTooLargeError(McpInputLimits.requestBodyBytes);
					// Settle the bounded body before SDK/diagnostic reads so chunked overflow stays a 413.
					const body = hasBody ? await request.text() : undefined;
					return await observedHandler.fetch(
						new Request(request.url, {
							method: request.method,
							headers: request.headers,
							signal,
							body: body === "" ? undefined : body,
						}),
					);
				} catch (error) {
					const oversized = error instanceof BodyTooLargeError;
					if (!oversized) console.error("Serakki Studio MCP request failed.", error);
					return Response.json(
						{
							jsonrpc: "2.0",
							error: {
								code: oversized ? -32000 : -32603,
								message: oversized
									? `Payload Too Large: Request body must not exceed ${McpInputLimits.requestBodyBytes} bytes`
									: "Internal server error",
							},
							id: null,
						},
						{
							status: oversized ? 413 : 500,
							headers: oversized
								? {
										connection: "close",
									}
								: undefined,
						},
					);
				}
			},
			{
				maxRequestBodySize: McpInputLimits.requestBodyBytes,
			},
		);
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: srvx declares an HTTP1/HTTP2 intersection; this listener supplies only node:http requests.
		const mcpNodeHandlerFn = srvxNodeHandlerFn as RequestListener;
		const boundNodeHandlerFn: NodeMcpHandler = (request, response) => {
			// The Node/Fetch bridge can close the response while the SDK awaits a tool.
			// Own the adapter promise until the exchange settles.
			void Promise.resolve()
				.then(() => mcpNodeHandlerFn(request, response))
				.catch((error) => {
					if (response.destroyed) return;
					console.error("Serakki Studio MCP response failed.", error);
					response.destroy();
				});
		};
		const boundArtworkImageHandlerFn: NodeMcpHandler = (request, response) => {
			const route = readArtworkImageRouteFn(request);
			if (route.kind === "bad-request") return writeBadRequestFn(response);
			if (route.kind === "not-found") return writeNotFoundFn(response);
			const projectId = readProjectContextFn();
			if (projectId === undefined) return writeNotFoundFn(response);
			const pin = route.url.searchParams.get("pin");
			const assertPinFx = Effect.gen(function* () {
				if (pin === null) return;
				const snapshot = yield* studio.repository.readProjectSnapshotFx(projectId);
				if (
					snapshot?.status !== "changed" ||
					readArtworkDownloadPinFn(snapshot.authoringToken) !== pin
				)
					return yield* Effect.fail(new Error("Artwork download publication changed."));
			});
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
					const image = await runPromiseFn<
						{
							readonly bytes: Buffer;
						},
						unknown
					>(
						Effect.gen(function* () {
							yield* assertPinFx;
							const rendered = yield* match(imageRequest)
								.with(
									{
										kind: "preview",
										encodedId: P.select(),
									},
									(encodedId) =>
										Effect.try(() =>
											IdKeySchema.parse(decodeURIComponent(encodedId)),
										).pipe(
											Effect.flatMap((artworkId) =>
												readArtworkPreviewFx({
													repository: studio.repository,
													projectId,
													artworkId,
												}),
											),
										),
								)
								.with(
									{
										kind: "atlas",
										artworks: P.select(),
									},
									(artworks) =>
										readArtworkAtlasFx({
											repository: studio.repository,
											projectId,
											artworks,
										}),
								)
								.exhaustive();
							yield* assertPinFx;
							return rendered;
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
		mcpHandler = observedHandler;
		nodeHandlerFn = boundNodeHandlerFn;
		artworkImageHandlerFn = boundArtworkImageHandlerFn;
		boardScreenshotHandlerFn = boundBoardScreenshotHandlerFn;
	});
	return {
		ensureStartedFx,
		handleRequestFn: (request, response) => {
			let pathname: string;
			try {
				pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
			} catch {
				writeBadRequestFn(response);
				return true;
			}
			// Status remains available before the SDK handler is initialized.
			if (pathname === "/api/mcp/status") {
				if (request.method !== "GET") {
					response
						.writeHead(405, {
							allow: "GET",
						})
						.end();
					return true;
				}
				writeJsonFn(response, 200, {
					local: readLocalConnectionFn(),
					projectOpen: readProjectContextFn() !== undefined,
				});
				return true;
			}
			const route = readMcpRouteFn(pathname);
			if (route === undefined) return false;
			const handlerFn = nodeHandlerFn;
			if (readLocalStatusFn().type !== "ready" || handlerFn === undefined) {
				if (route === "mcp")
					writeJsonFn(response, 503, {
						...readLocalConnectionFn(),
						statusUrl: "/api/mcp/status",
					});
				else writeNotFoundFn(response);
				return true;
			}
			match(route)
				.with("mcp", () => handlerFn(request, response))
				.with("artwork", () => artworkImageHandlerFn?.(request, response))
				.with("board-screenshot", () => boardScreenshotHandlerFn?.(request, response))
				.exhaustive();
			return true;
		},
		clearBoardScreenshotsFn: () => boardScreenshots.clear(),
		closeFx,
		closeSyncFn: () => {
			closeSqlSyncFn?.();
			void mcpHandler
				?.close()
				.catch((error) =>
					console.error("Serakki Studio MCP handler could not close.", error),
				);
			mcpHandler = undefined;
			nodeHandlerFn = undefined;
			artworkImageHandlerFn = undefined;
			boardScreenshotHandlerFn = undefined;
			boardScreenshots.clear();
		},
	} satisfies McpHttpHandlerOwnership;
});
