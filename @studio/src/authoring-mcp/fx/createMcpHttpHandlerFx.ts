// long-file: 370 lines; one MCP listener owner: readiness, status, SDK transport, Artwork image route and the Board screenshot publication store with its route.
import { readArtworkImagePathFn } from "~studio/authoring-mcp/fn/readArtworkImagePathFn";
import type { StudioMcpHost } from "~studio/authoring-mcp/type/StudioMcpHost";
import type { StudioMcpRunPromiseFn } from "~studio/authoring-mcp/type/StudioMcpRunPromiseFn";
import { createMcpDiagnosticHandlerFx } from "~studio/authoring-mcp/fx/createMcpDiagnosticHandlerFx";
import { readArtworkPreviewFx } from "~studio/authoring-mcp/fx/readArtworkPreviewFx";
import { readArtworkAtlasFx } from "~studio/authoring-mcp/fx/readArtworkAtlasFx";
import { createArtworkImageRouteFx } from "~studio/authoring-mcp/fx/createArtworkImageRouteFx";
import { randomBytes } from "node:crypto";
import { createMcpHandler, type McpHttpHandler } from "@modelcontextprotocol/server";
import { McpInputLimits } from "~studio/authoring-mcp/constant/McpInputLimits";
import { Effect } from "effect";
import { match, P } from "ts-pattern";

import type { createMcpEvidenceFx } from "~studio/authoring-mcp/fx/createMcpEvidenceFx";
import { createServerFx } from "~studio/authoring-mcp/fx/createServerFx";
import { EngineImage } from "~/engine-worker/service/EngineImage";

export namespace createMcpHttpHandlerFx {
	export interface Props extends StudioMcpHost {
		readonly readProjectContextFn: () => string | undefined;
		readonly readProjectContextEpochFn: () => number;
		readonly registerBuildEvidenceFx: createMcpEvidenceFx.Output["registerFx"];
		readonly runPromiseFn: StudioMcpRunPromiseFn;
	}
}

const textResponseFn = (status: number, text: string) =>
	new Response(text, {
		status,
		headers: {
			"content-type": "text/plain; charset=utf-8",
		},
	});

const notFoundResponseFn = () => textResponseFn(404, "Not found");

const jsonResponseFn = (status: number, body: unknown) =>
	new Response(JSON.stringify(body), {
		status,
		headers: {
			"content-type": "application/json; charset=utf-8",
			"cache-control": "no-store",
		},
	});

const boardScreenshotPath = /^\/api\/board\/screenshots\/([A-Za-z0-9_-]{32})\.png$/u;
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

const pngResponseFn = (bytes: Buffer) =>
	new Response(new Uint8Array(bytes), {
		status: 200,
		headers: {
			"content-type": "image/png",
			"content-length": String(bytes.byteLength),
			"cache-control": "private, no-store",
			"referrer-policy": "no-referrer",
			"x-content-type-options": "nosniff",
		},
	});

type McpRoute = "mcp" | "artwork" | "board-screenshot";

const readMcpRouteFn = (pathname: string): McpRoute | undefined => {
	if (pathname === "/api/mcp") return "mcp";
	if (readArtworkImagePathFn(pathname) !== undefined) return "artwork";
	if (boardScreenshotPath.test(pathname)) return "board-screenshot";
	return undefined;
};

/**
 * Owns MCP request routing on the application's existing HTTP listener. The SDK bounds the
 * request body (HTTP 413 in the JSON-RPC error envelope); transport failures return a private
 * JSON-RPC 500.
 */
export const createMcpHttpHandlerFx = Effect.fn("createMcpHttpHandlerFx")(function* ({
	writeMcpLogFx,
	studio,
	boardCommandFx,
	refreshProjectFx,
	notifyProjectChangedFn,
	readProjectContextFn,
	readProjectContextEpochFn,
	registerBuildEvidenceFx,
	runPromiseFn,
}: createMcpHttpHandlerFx.Props) {
	const image = yield* EngineImage;
	let mcpHandler: McpHttpHandler | undefined;
	let started:
		| {
				readonly mcpFn: (request: Request) => Promise<Response>;
				readonly artworkFn: (request: Request) => Response | Promise<Response>;
				readonly boardScreenshotFn: (request: Request) => Response;
		  }
		| undefined;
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
				action: "Check application diagnostics and restore Studio storage, then restart Studio.",
			};
		if (started !== undefined)
			return {
				status: "ready",
				code: "MCP_READY",
				message: "Local MCP is ready.",
				action: "Connect to /api/mcp; open a Studio project to use project tools.",
			};
		return {
			status: "unavailable",
			code: "MCP_INITIALIZATION_FAILED",
			message: "The local MCP handler is not running.",
			action: "Check application diagnostics, then restart Studio.",
		};
	};

	const closeFx = Effect.tryPromise({
		try: async () => {
			const currentHandler = mcpHandler;
			mcpHandler = undefined;
			started = undefined;
			boardScreenshots.clear();
			await (currentHandler?.close() ?? Promise.resolve());
		},
		catch: (cause) => cause,
	});
	const startFx = Effect.gen(function* () {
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
		const observedHandler =
			writeMcpLogFx === undefined
				? handler
				: yield* createMcpDiagnosticHandlerFx({
						handler,
						writeMcpLogFx,
						readProjectContextFn,
						runPromiseFn,
					});
		const readArtworkImageFn = yield* createArtworkImageRouteFx({
			repository: studio.repository,
			readProjectContextFn,
			runPromiseFn,
		});
		mcpHandler = observedHandler;
		started = {
			mcpFn: async (request) => {
				try {
					const response = await observedHandler.fetch(request);
					if (response.status !== 413) return response;
					// The SDK refuses without reading the upload; closing the connection discards it.
					const headers = new Headers(response.headers);
					headers.set("connection", "close");
					return new Response(response.body, {
						status: response.status,
						headers,
					});
				} catch (error) {
					console.error("Serakki Studio MCP request failed.", error);
					return Response.json(
						{
							jsonrpc: "2.0",
							error: {
								code: -32603,
								message: "Internal server error",
							},
							id: null,
						},
						{
							status: 500,
						},
					);
				}
			},
			artworkFn: (request) =>
				match(readArtworkImageFn(request))
					.with(
						{
							kind: "bad-request",
						},
						() => textResponseFn(400, "Bad request"),
					)
					.with(
						{
							kind: "not-found",
						},
						notFoundResponseFn,
					)
					.with(
						{
							kind: "busy",
						},
						() =>
							new Response(null, {
								status: 429,
								headers: {
									"retry-after": "1",
								},
							}),
					)
					.with(
						{
							kind: "rendering",
							bytes: P.select(),
						},
						(bytes) =>
							bytes.then(
								(png) =>
									png === undefined ? notFoundResponseFn() : pngResponseFn(png),
								notFoundResponseFn,
							),
					)
					.exhaustive(),
			boardScreenshotFn: (request) => {
				const match = boardScreenshotPath.exec(new URL(request.url).pathname);
				const snapshot = match === null ? undefined : boardScreenshots.get(match[1]!);
				return request.method !== "GET" ||
					snapshot === undefined ||
					readProjectContextFn() !== snapshot.projectId
					? notFoundResponseFn()
					: pngResponseFn(snapshot.bytes);
			},
		};
	});
	return {
		startFx,
		isReadyFn: () => started !== undefined,
		fetchFn: (request: Request): Response | Promise<Response> => {
			let url: URL;
			try {
				url = new URL(request.url, "http://127.0.0.1");
			} catch {
				return textResponseFn(400, "Bad request");
			}
			// Status remains available before the SDK handler is initialized.
			if (url.pathname === "/api/mcp/status")
				return request.method === "GET"
					? jsonResponseFn(200, {
							local: readLocalConnectionFn(),
							projectOpen: readProjectContextFn() !== undefined,
						})
					: new Response(null, {
							status: 405,
							headers: {
								allow: "GET",
							},
						});
			const route = readMcpRouteFn(url.pathname);
			if (route === undefined)
				return new Response(null, {
					status: 404,
				});
			if (started === undefined)
				return route === "mcp"
					? jsonResponseFn(503, {
							...readLocalConnectionFn(),
							statusUrl: "/api/mcp/status",
						})
					: notFoundResponseFn();
			switch (route) {
				case "mcp":
					return started.mcpFn(request);
				case "artwork":
					return started.artworkFn(request);
				case "board-screenshot":
					return started.boardScreenshotFn(request);
				default:
					return route satisfies never;
			}
		},
		clearBoardScreenshotsFn: () => boardScreenshots.clear(),
		closeFx,
		closeSyncFn: () => {
			void mcpHandler
				?.close()
				.catch((error) =>
					console.error("Serakki Studio MCP handler could not close.", error),
				);
			mcpHandler = undefined;
			started = undefined;
			boardScreenshots.clear();
		},
	};
});
