import { type BigIntStats, constants } from "node:fs";
import { open } from "node:fs/promises";
import { serveResourceFx } from "~/resource-delivery/fx/serveResourceFx";
import { readResourceFileVersionFn } from "~studio/resource-delivery/fn/readResourceFileVersionFn";

/** Native autosave replaces the directory entry; the response streams the inode it verified. */
const openVersionedFileFn =
	(request: Request, fileVersion: string): serveResourceFx.OpenFileFn =>
	async (file) => {
		const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK);
		let metadata: BigIntStats;
		try {
			metadata = await handle.stat({
				bigint: true,
			});
		} catch (cause) {
			await handle.close();
			throw cause;
		}
		if (
			metadata.isFile() &&
			readResourceFileVersionFn({
				size: Number(metadata.size),
				mtimeMs: metadata.mtime.getTime(),
				birthtimeMs: metadata.birthtime.getTime(),
				// Effect's Node FileSystem exposes these identities as unsigned 64-bit values.
				dev: BigInt.asUintN(64, metadata.dev),
				ino: BigInt.asUintN(64, metadata.ino),
			}) !== fileVersion
		) {
			await handle.close();
			return new Response("Studio resource version is outdated.", {
				status: 409,
			});
		}
		return {
			metadata,
			createReadStreamFn: (range) =>
				handle.createReadStream({
					...range,
					signal: request.signal,
				}),
			closeFn: () => handle.close(),
		};
	};

/** Serves a repository-admitted Studio resource; a canonical disk body must still match its admitted file version. */
export const serveStudioResourceFx = (
	request: Request,
	location: serveResourceFx.Location & {
		readonly fileVersion?: string;
	},
) =>
	location.fileVersion === undefined
		? serveResourceFx(request, location)
		: serveResourceFx(request, location, openVersionedFileFn(request, location.fileVersion));
