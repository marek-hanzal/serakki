import type { StudioMcpHost } from "~studio/authoring-mcp/type/StudioMcpHost";
import type { StudioMcpRunPromiseFn } from "~studio/authoring-mcp/type/StudioMcpRunPromiseFn";
import { createMcpDiagnosticHandlerFx } from "~studio/authoring-mcp/fx/createMcpDiagnosticHandlerFx";
import { readArtworkPreviewFx } from "~studio/authoring-mcp/fx/readArtworkPreviewFx";
import { readArtworkAtlasFx } from "~studio/authoring-mcp/fx/readArtworkAtlasFx";
import { createMcpHandler, type McpHttpHandler } from "@modelcontextprotocol/server";
import { McpInputLimits } from "~studio/authoring-mcp/constant/McpInputLimits";
import { Effect } from "effect";

import { createServerFx } from "~studio/authoring-mcp/fx/createServerFx";
import { EngineImage } from "~/engine-worker/service/EngineImage";

export namespace createMcpHttpHandlerFx {
	export interface Props extends StudioMcpHost {
		readonly readProjectContextFn: () => string | undefined;
		readonly runPromiseFn: StudioMcpRunPromiseFn;
	}
}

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
	runPromiseFn,
}: createMcpHttpHandlerFx.Props) {
	const image = yield* EngineImage;
	let mcpHandler: McpHttpHandler | undefined;
	let serveFn: ((request: Request) => Promise<Response>) | undefined;
	const readUnavailableFn = () =>
		studio.type === "unavailable"
			? {
					code: "STUDIO_STORAGE_UNAVAILABLE",
					message: "Studio project storage is unavailable.",
					action: "Check application diagnostics and restore Studio storage, then restart Studio.",
				}
			: {
					code: "MCP_INITIALIZATION_FAILED",
					message: "The local MCP handler is not running.",
					action: "Check application diagnostics, then restart Studio.",
				};

	const closeFx = Effect.tryPromise({
		try: async () => {
			const currentHandler = mcpHandler;
			mcpHandler = undefined;
			serveFn = undefined;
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
			notifyProjectChangedFn,
			readProjectContextFn,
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
		mcpHandler = observedHandler;
		serveFn = async (request) => {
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
		};
	});
	return {
		startFx,
		fetchFn: (request: Request): Response | Promise<Response> => {
			let url: URL;
			try {
				url = new URL(request.url, "http://127.0.0.1");
			} catch {
				return new Response("Bad request", {
					status: 400,
					headers: {
						"content-type": "text/plain; charset=utf-8",
					},
				});
			}
			if (url.pathname !== "/api/mcp")
				return new Response(null, {
					status: 404,
				});
			if (serveFn !== undefined) return serveFn(request);
			return Response.json(readUnavailableFn(), {
				status: 503,
				headers: {
					"cache-control": "no-store",
				},
			});
		},
		closeFx,
		closeSyncFn: () => {
			void mcpHandler
				?.close()
				.catch((error) =>
					console.error("Serakki Studio MCP handler could not close.", error),
				);
			mcpHandler = undefined;
			serveFn = undefined;
		},
	};
});
