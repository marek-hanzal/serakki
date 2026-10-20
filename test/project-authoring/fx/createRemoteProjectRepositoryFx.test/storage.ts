import { Effect } from "effect";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { onTestFinished } from "vitest";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { createRemoteProjectRepositoryFx } from "~/project-authoring/fx/createRemoteProjectRepositoryFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";

export const createStorageFn = () => {
	const files = new Map<
		string,
		{
			bytes: Uint8Array;
			modifiedAtMs: number;
			etag: string;
		}
	>();
	const rejected = new Set<string>();
	let revision = 0;
	const fileSystem: RemoteFileSystem = {
		readFilesFx: (paths) =>
			Effect.forEach(paths, (path) =>
				fileSystem.readFx(path).pipe(
					Effect.result,
					Effect.map(
						(bytes) =>
							[
								path,
								bytes,
							] as const,
					),
				),
			).pipe(Effect.map((entries) => new Map(entries))),
		writeFilesFx: (files) =>
			Effect.forEach(files, ({ path, bytes, contentType }) =>
				fileSystem.writeFx(path, bytes, contentType),
			).pipe(Effect.asVoid),
		removeFilesFx: (paths) =>
			Effect.forEach(paths, (path) => fileSystem.removeFx(path)).pipe(Effect.asVoid),
		readFx: (path) => Effect.sync(() => files.get(path)?.bytes.slice() ?? null),
		writeFx: (path, bytes) =>
			Effect.suspend(() => {
				if (rejected.has(path)) return Effect.fail(new Error(`Upload rejected: ${path}`));
				return Effect.sync(() => {
					revision += 1;
					files.set(path, {
						bytes: Uint8Array.from(bytes),
						modifiedAtMs: revision,
						etag: String(revision),
					});
				});
			}),
		removeFx: (path) =>
			Effect.sync(() => {
				files.delete(path);
			}),
		statFx: (path) =>
			Effect.sync(() => {
				const file = files.get(path);
				return file === undefined
					? null
					: {
							size: file.bytes.byteLength,
							modifiedAtMs: file.modifiedAtMs,
							etag: file.etag,
						};
			}),
		listFx: (prefix) =>
			Effect.sync(() =>
				[
					...files,
				]
					.filter(([path]) => path.startsWith(prefix))
					.map(([path, file]) => ({
						path,
						size: file.bytes.byteLength,
						modifiedAtMs: file.modifiedAtMs,
						etag: file.etag,
					}))
					.sort((left, right) => left.path.localeCompare(right.path)),
			),
		urlFx: (path, version) =>
			Effect.succeed({
				key: JSON.stringify([
					path,
					version,
				]),
				useFx: (consumeFx) => consumeFx(`https://files.example.test/${path}`),
			}),
	};
	return {
		files,
		rejected,
		fileSystem,
	};
};

export const createRepositoryFx = (
	fileSystem: RemoteFileSystem,
	assertProjectIdAvailableFx: (
		projectId: string,
	) => Effect.Effect<void, ProjectRepositoryError> = () => Effect.void,
) =>
	Effect.gen(function* () {
		const admission = yield* createProjectWriteAdmissionFx;
		const repository = yield* createRemoteProjectRepositoryFx(
			fileSystem,
			assertProjectIdAvailableFx,
		).pipe(Effect.provideService(ProjectWriteAdmission, admission));
		onTestFinished(() => Effect.runPromise(repository.closeFx));
		return repository;
	});

export const downloadFn = async (fileSystem: RemoteFileSystem, prefix: string, root: string) => {
	for (const { path } of await Effect.runPromise(fileSystem.listFx(prefix))) {
		const bytes = await Effect.runPromise(fileSystem.readFx(path));
		if (bytes === null) throw new Error(`Missing download: ${path}`);
		const target = join(root, path.slice(prefix.length));
		await mkdir(dirname(target), {
			recursive: true,
		});
		await writeFile(target, bytes);
	}
};

export const uploadFn = async (fileSystem: RemoteFileSystem, prefix: string, root: string) => {
	const directories = [
		"",
	];
	for (const directory of directories) {
		for (const entry of await readdir(join(root, directory), {
			withFileTypes: true,
		})) {
			const relative = directory + entry.name;
			if (entry.isDirectory()) directories.push(`${relative}/`);
			else
				await Effect.runPromise(
					fileSystem.writeFx(
						`${prefix}${relative}`,
						await readFile(join(root, relative)),
					),
				);
		}
	}
};
