import { net } from "electron";
import { readFile, stat } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Effect } from "effect";
import { z } from "zod";

import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { readResourceContentTypeFn } from "~/game-config-resource/fn/readResourceContentTypeFn";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { readByteRangeFn } from "../protocol/readByteRangeFn";

const InstallationResourceSchema = z
	.object({
		contentHash: z.string().regex(/^[a-f0-9]{64}$/),
		packageId: z.string().min(1),
		resources: z.array(
			z
				.object({
					uid: IdSchema,
					type: ResourceTypeSchema,
					path: z.string(),
					size: z.number().int().nonnegative(),
				})
				.strict(),
		),
	})
	.passthrough();

export namespace createGameResourceProtocolFx {
	export interface Props {
		readonly installationsRoot: string;
		readonly isTrustedUrlFn: (url: string) => boolean;
	}
}

/** Streams requested installed-game resources from the native filesystem. */
export const createGameResourceProtocolFx = Effect.fn("createGameResourceProtocolFx")(
	({ installationsRoot, isTrustedUrlFn }: createGameResourceProtocolFx.Props) =>
		Effect.succeed({
			handleRequestFx: (request: Request) =>
				Effect.tryPromise({
					// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: One request owns ordered trust, installation identity, containment, range, and response checks before streaming native bytes.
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
						// JSON preserves exact UTF-16 identities through the URL UTF-8 boundary.
						const packageId = IdSchema.parse(
							JSON.parse(url.searchParams.get("packageId") ?? "null"),
						);
						const contentHash = url.searchParams.get("contentHash");
						const resourceUid = IdSchema.parse(
							JSON.parse(url.searchParams.get("resourceUid") ?? "null"),
						);
						if (
							// biome-ignore lint/plugin/review-long-condition: Native resources require the exact protocol route and three complete identity fields.
							url.protocol !== "serakki:" ||
							url.host !== "app" ||
							url.pathname !== "/game/resource" ||
							!packageId ||
							!contentHash ||
							!resourceUid ||
							Array.from(url.searchParams.keys()).length !== 3
						)
							return new Response("Game resource was not found.", {
								status: 404,
							});
						const root = join(
							installationsRoot,
							encodeGameProjectFileStemFn(packageId),
							contentHash,
						);
						const installation = InstallationResourceSchema.parse(
							JSON.parse(await readFile(join(root, "installation.json"), "utf8")),
						);
						if (
							installation.packageId !== packageId ||
							installation.contentHash !== contentHash
						)
							return new Response("Game resource was not found.", {
								status: 404,
							});
						const resource = installation.resources.find(
							({ uid }) => uid === resourceUid,
						);
						if (resource === undefined)
							return new Response("Game resource was not found.", {
								status: 404,
							});
						const resourcePath = resolve(root, resource.path);
						const contained = relative(root, resourcePath);
						// biome-ignore lint/plugin/review-if-heavy-block: Resource admission rejects each distinct package, manifest, path, file, or range failure before native fetch.
						if (
							contained === "" ||
							contained.startsWith("..") ||
							resourcePath !== resolve(root, contained)
						)
							return new Response("Game resource was not found.", {
								status: 404,
							});
						const info = await stat(resourcePath);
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
