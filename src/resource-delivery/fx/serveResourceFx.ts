import { Effect } from "effect";
import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { Readable } from "node:stream";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { readResourceContentTypeFn } from "~/game-config-resource/fn/readResourceContentTypeFn";

/** Repository admission supplies the exact resource; this boundary owns native streaming and byte ranges. */
export const serveResourceFx = (
	request: Request,
	location: {
		readonly root: string;
		readonly path: string;
		readonly type: ResourceTypeSchema.Type;
	},
) =>
	Effect.tryPromise({
		try: async () => {
			const root = await realpath(location.root);
			const file = await realpath(location.path);
			const contained = relative(root, file);
			if (
				contained === "" ||
				contained.startsWith("..") ||
				isAbsolute(contained) ||
				file !== resolve(root, relative(location.root, location.path))
			)
				return new Response(null, {
					status: 404,
				});
			const metadata = await stat(file);
			if (!metadata.isFile())
				return new Response(null, {
					status: 404,
				});
			const headers = new Headers({
				"Content-Type": readResourceContentTypeFn(location.type),
				"Cache-Control": "no-store",
				"X-Content-Type-Options": "nosniff",
				"Accept-Ranges": "bytes",
				"Last-Modified": metadata.mtime.toUTCString(),
			});
			let start = 0;
			let end = metadata.size - 1;
			let status = 200;
			const range = request.method === "HEAD" ? null : request.headers.get("range");
			if (range !== null) {
				const matched = /^bytes=(\d*)-(\d*)$/u.exec(range);
				if (matched === null || (matched[1] === "" && matched[2] === ""))
					return new Response(null, {
						status: 416,
						headers: {
							"Content-Range": `bytes */${metadata.size}`,
						},
					});
				start =
					matched[1] === ""
						? Math.max(0, metadata.size - Number(matched[2]))
						: Number(matched[1]);
				end =
					matched[1] === "" || matched[2] === ""
						? metadata.size - 1
						: Math.min(Number(matched[2]), metadata.size - 1);
				if (
					!Number.isSafeInteger(start) ||
					!Number.isSafeInteger(end) ||
					start > end ||
					start >= metadata.size
				)
					return new Response(null, {
						status: 416,
						headers: {
							"Content-Range": `bytes */${metadata.size}`,
						},
					});
				status = 206;
				headers.set("Content-Range", `bytes ${start}-${end}/${metadata.size}`);
			}
			headers.set("Content-Length", String(Math.max(0, end - start + 1)));
			if (request.method === "HEAD" || metadata.size === 0)
				return new Response(null, {
					status,
					headers,
				});
			const stream = createReadStream(file, {
				start,
				end,
			});
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: Node declares its web adapter independently of DOM streams; the adapter emits the file's Uint8Array chunks and implements cancellation.
			const body = Readable.toWeb(stream) as ReadableStream<Uint8Array>;
			return new Response(body, {
				status,
				headers,
			});
		},
		catch: (cause) => cause,
	});
