import { Effect } from "effect";
import { constants, createReadStream, type ReadStream } from "node:fs";
import { open, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { Readable } from "node:stream";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { readResourceContentTypeFn } from "~/game-config-resource/fn/readResourceContentTypeFn";
import { readProjectResourceVersionFn } from "~/project-authoring/fn/readProjectResourceVersionFn";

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

/** Repository admission supplies the exact resource; this boundary owns native streaming and byte ranges. */
export const serveResourceFx = (
	request: Request,
	location: {
		readonly root: string;
		readonly path: string;
		readonly type: ResourceTypeSchema.Type;
		readonly fileVersion?: string;
	},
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
			const handle =
				location.fileVersion === undefined
					? undefined
					: await open(file, constants.O_RDONLY | constants.O_NONBLOCK);
			let stream: ReadStream | undefined;
			try {
				signal.throwIfAborted();
				const metadata =
					handle === undefined
						? await stat(file, {
								bigint: true,
							})
						: await handle.stat({
								bigint: true,
							});
				if (!metadata.isFile())
					return new Response(null, {
						status: 404,
					});
				const size = Number(metadata.size);
				if (
					location.fileVersion !== undefined &&
					readProjectResourceVersionFn({
						size,
						mtimeMs: metadata.mtime.getTime(),
						birthtimeMs: metadata.birthtime.getTime(),
						// Effect's Node FileSystem exposes these identities as unsigned 64-bit values.
						dev: BigInt.asUintN(64, metadata.dev),
						ino: BigInt.asUintN(64, metadata.ino),
					}) !== location.fileVersion
				)
					return new Response("Studio resource version is outdated.", {
						status: 409,
					});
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
				// Native autosave replaces the directory entry. This stream keeps the verified inode.
				stream =
					handle === undefined
						? createReadStream(file, {
								start,
								end,
							})
						: handle.createReadStream({
								start,
								end,
								signal: request.signal,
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
				if (stream === undefined) await handle?.close();
			}
		},
		catch: (cause) => cause,
	});
