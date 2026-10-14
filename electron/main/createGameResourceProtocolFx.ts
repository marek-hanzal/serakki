import { net } from "electron";
import { stat } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Effect } from "effect";

import { readResourceContentTypeFn } from "~/game-config-resource/fn/readResourceContentTypeFn";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { readByteRangeFn } from "../protocol/readByteRangeFn";
import type { FilesystemGameDirectoryCatalog } from "./game-catalog/createFilesystemGameDirectoryCatalogFx";

export namespace createGameResourceProtocolFx {
	export interface Props {
		readonly readResourceFn: FilesystemGameDirectoryCatalog["readResourceFn"];
		readonly isTrustedUrlFn: (url: string) => boolean;
	}
}

/** Streams requested installed-game resources from the native filesystem. */
export const createGameResourceProtocolFx = Effect.fn("createGameResourceProtocolFx")(
	({ readResourceFn, isTrustedUrlFn }: createGameResourceProtocolFx.Props) =>
		Effect.succeed({
			handleRequestFx: (request: Request) =>
				Effect.tryPromise({
					try: async () => {
						if (request.method !== "GET" && request.method !== "HEAD")
							return new Response("Method not allowed.", {
								status: 405,
							});
						const origin = request.headers.get("Origin");
						if (
							// biome-ignore lint/plugin/review-long-condition: Either untrusted Origin or untrusted referrer denies this native resource.
							(origin !== null && !isTrustedUrlFn(origin)) ||
							(request.referrer !== "" &&
								request.referrer !== "about:client" &&
								!isTrustedUrlFn(request.referrer))
						)
							return new Response("Untrusted renderer origin.", {
								status: 403,
							});
						const url = new URL(request.url);
						const sessionId = url.searchParams.get("sessionId");
						const resourceUid = IdSchema.parse(
							JSON.parse(url.searchParams.get("resourceUid") ?? "null"),
						);
						if (
							// biome-ignore lint/plugin/review-long-condition: Route and its two identity fields form one native resource URL contract.
							url.protocol !== "serakki:" ||
							url.host !== "app" ||
							url.pathname !== "/game/resource" ||
							!sessionId ||
							Array.from(url.searchParams.keys()).length !== 2
						)
							return new Response("Game resource was not found.", {
								status: 404,
							});
						const resource = readResourceFn(sessionId, resourceUid);
						if (resource === undefined)
							return new Response("Game resource was not found.", {
								status: 404,
							});
						const root = resource.root;
						const resourcePath = resolve(resource.path);
						const contained = relative(root, resourcePath);
						if (
							contained === "" ||
							contained.startsWith("..") ||
							resourcePath !== resolve(root, contained)
						)
							return new Response("Game resource was not found.", {
								status: 404,
							});
						const info = await stat(resourcePath);
						// biome-ignore lint/plugin/review-if-heavy-block: Ordered method, trust, URL, resource, containment and file guards reject independent request failures before streaming.
						if (!info.isFile())
							return new Response("Game resource was not found.", {
								status: 404,
							});
						const byteRange = readByteRangeFn(request.headers.get("Range"), info.size);
						if (byteRange.type === "invalid")
							return new Response(null, {
								headers: {
									"Accept-Ranges": "bytes",
									"Content-Range": `bytes */${info.size}`,
								},
								status: 416,
							});
						const response = await net.fetch(pathToFileURL(resourcePath).toString(), {
							method: request.method,
							...(byteRange.type === "full"
								? {}
								: {
										headers: {
											Range: `bytes=${byteRange.start}-${byteRange.end}`,
										},
									}),
						});
						const headers = new Headers(response.headers);
						headers.set("Accept-Ranges", "bytes");
						headers.set("Content-Type", readResourceContentTypeFn(resource.type));
						if (byteRange.type === "full")
							headers.set("Content-Length", String(info.size));
						else {
							headers.set("Content-Length", String(byteRange.length));
							headers.set(
								"Content-Range",
								`bytes ${byteRange.start}-${byteRange.end}/${info.size}`,
							);
						}
						if (origin !== null) {
							headers.set("Access-Control-Allow-Origin", origin);
							headers.set("Vary", "Origin");
						}
						headers.set("X-Content-Type-Options", "nosniff");
						return new Response(response.body, {
							status: byteRange.type === "partial" ? 206 : response.status,
							headers,
						});
					},
					catch: () => new Error("Game resource was not found."),
				}).pipe(
					Effect.catch(() =>
						Effect.succeed(
							new Response("Game resource was not found.", {
								status: 404,
							}),
						),
					),
				),
		}),
);
