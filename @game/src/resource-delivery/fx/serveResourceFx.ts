import { Effect } from "effect";
import { type BigIntStats, createReadStream, type ReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { Readable } from "node:stream";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { readResourceContentTypeFn } from "~/game-config-resource/fn/readResourceContentTypeFn";

const readByteRangeFn = (
	range: string | null,
	size: number,
):
	| {
			readonly start: number;
			readonly end: number;
			readonly status: 200 | 206;
	  }
	| undefined => {
	if (range === null)
		return {
			start: 0,
			end: size - 1,
			status: 200,
		};
	const matched = /^bytes=(\d*)-(\d*)$/u.exec(range);
	if (matched === null || (matched[1] === "" && matched[2] === "")) return undefined;
	const start = matched[1] === "" ? Math.max(0, size - Number(matched[2])) : Number(matched[1]);
	const end =
		matched[1] === "" || matched[2] === "" ? size - 1 : Math.min(Number(matched[2]), size - 1);
	if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size)
		return undefined;
	return {
		start,
		end,
		status: 206,
	};
};

export namespace serveResourceFx {
	export interface Location {
		readonly root: string;
		readonly path: string;
		readonly type: ResourceTypeSchema.Type;
	}
	/** One native file opened for a response; its stream reads the file its metadata describes. */
	export interface File {
		readonly metadata: BigIntStats;
		readonly createReadStreamFn: (range: {
			readonly start: number;
			readonly end: number;
		}) => ReadStream;
		/** Releases the file when no stream took it over. */
		readonly closeFn: () => Promise<void>;
	}
	/** Opens the contained file, or answers in its place before any header is written. */
	export type OpenFileFn = (file: string) => Promise<File | Response>;
}

const openPathFn: serveResourceFx.OpenFileFn = async (file) => ({
	metadata: await stat(file, {
		bigint: true,
	}),
	createReadStreamFn: (range) => createReadStream(file, range),
	closeFn: async () => undefined,
});

/**
 * Repository admission supplies the exact resource; this boundary owns containment, native
 * streaming and byte ranges. `openFileFn` lets an extension pin the file it admitted.
 */
export const serveResourceFx = (
	request: Request,
	location: serveResourceFx.Location,
	openFileFn: serveResourceFx.OpenFileFn = openPathFn,
) =>
	Effect.tryPromise({
		try: async (signal) => {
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
			signal.throwIfAborted();
			const opened = await openFileFn(file);
			if (opened instanceof Response) return opened;
			const { metadata } = opened;
			let stream: ReadStream | undefined;
			try {
				if (!metadata.isFile())
					return new Response(null, {
						status: 404,
					});
				const size = Number(metadata.size);
				const headers = new Headers({
					"Content-Type": readResourceContentTypeFn(location.type),
					"Cache-Control": "no-store",
					"X-Content-Type-Options": "nosniff",
					"Accept-Ranges": "bytes",
					"Last-Modified": metadata.mtime.toUTCString(),
				});
				const range = readByteRangeFn(
					request.method === "HEAD" ? null : request.headers.get("range"),
					size,
				);
				if (range === undefined)
					return new Response(null, {
						status: 416,
						headers: {
							"Content-Range": `bytes */${size}`,
						},
					});
				const { start, end, status } = range;
				if (status === 206) headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
				headers.set("Content-Length", String(Math.max(0, end - start + 1)));
				if (request.method === "HEAD" || size === 0)
					return new Response(null, {
						status,
						headers,
					});
				signal.throwIfAborted();
				stream = opened.createReadStreamFn({
					start,
					end,
				});
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: Node declares its web adapter independently of DOM streams; the adapter emits the file's Uint8Array chunks and implements cancellation.
				const body = Readable.toWeb(stream) as ReadableStream<Uint8Array>;
				return new Response(body, {
					status,
					headers,
				});
			} catch (cause) {
				stream?.destroy();
				throw cause;
			} finally {
				if (stream === undefined) await opened.closeFn();
			}
		},
		catch: (cause) => cause,
	});
