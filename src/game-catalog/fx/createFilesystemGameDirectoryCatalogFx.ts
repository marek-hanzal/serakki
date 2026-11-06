import { type GameDirectoryFileSchema } from "~/game-catalog/schema/GameDirectoryFileSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { basename, join } from "node:path";
import { Effect, FileSystem, Option, Path, Semaphore } from "effect";
import { z } from "zod";
import { type GameBackend } from "~/game-catalog/service/GameBackend";
import { createVisualThumbnailFx } from "~/game-config-resource/fx/createVisualThumbnailFx";
import { type GameDirectory } from "~/game-directory/type/GameDirectory";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { cleanupFilesystemPendingFileFx } from "~/filesystem-write/fx/cleanupFilesystemPendingFileFx";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { type FilesystemGameDirectoryCatalog } from "~/game-catalog/service/FilesystemGameDirectoryCatalog";
import { type FilesystemGameResourceLocation } from "~/game-catalog/type/FilesystemGameResourceLocation";
import type { SerakkiBuildSchema } from "~/application-build/schema/SerakkiBuildSchema";
import { readPackTitleTranslationsFn } from "~/pack-translation/fn/readPackTitleTranslationsFn";
interface Candidate {
	readonly root: string;
	readonly source: "bundled" | "user";
	readonly isDefault: boolean;
	readonly directory: GameDirectory;
}

export namespace createFilesystemGameDirectoryCatalogFx {
	export interface Props {
		readonly mode: SerakkiBuildSchema.Type["mode"];
		readonly bundledRoot: string;
		readonly apiBaseUrl: string;
		readonly userRoot: string;
		readonly fileSystem?: FileSystem.FileSystem;
	}
}

const RootsSchema = z.array(z.string().min(1));

/** Owns selected directory paths and scoped native URL grants; game files remain at their source. */
export const createFilesystemGameDirectoryCatalogFx = Effect.fn(
	"createFilesystemGameDirectoryCatalogFx",
)(function* ({
	mode,
	bundledRoot,
	apiBaseUrl,
	userRoot,
	fileSystem: provided,
}: createFilesystemGameDirectoryCatalogFx.Props) {
	const fileSystem = provided ?? (yield* FileSystem.FileSystem);
	const path = yield* Path.Path;
	const filesystemWrite = yield* createFilesystemWriteFx();
	const operations = yield* Semaphore.make(1);
	const catalogFile = join(userRoot, "directories.json");
	const catalogLock = join(userRoot, "directories.lock");
	const sessions = new Map<
		string,
		{
			readonly consumerId: string;
			readonly resources: ReadonlyMap<string, FilesystemGameResourceLocation>;
		}
	>();
	const provideFx = <A, E>(effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>) =>
		effect.pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
			Effect.provideService(Path.Path, path),
		);
	const readRootsFx = Effect.fn("GameDirectoryCatalog.readRootsFx")(function* () {
		if (!(yield* fileSystem.exists(catalogFile))) return [];
		const source = yield* fileSystem.readFileString(catalogFile);
		return yield* Effect.try({
			try: () => RootsSchema.parse(JSON.parse(source)),
			catch: (cause) => cause,
		});
	});
	const writeRootsFx = Effect.fn("GameDirectoryCatalog.writeRootsFx")(function* (
		roots: ReadonlyArray<string>,
	) {
		yield* fileSystem.makeDirectory(userRoot, {
			recursive: true,
		});
		const temporary = join(userRoot, `.${yield* (yield* RuntimeIdentityFx)}.pending`);
		yield* fileSystem.writeFileString(temporary, JSON.stringify(roots)).pipe(
			Effect.andThen(fileSystem.rename(temporary, catalogFile)),
			Effect.uninterruptible,
			Effect.ensuring(
				cleanupFilesystemPendingFileFx({
					fileSystem,
					pending: temporary,
				}),
			),
		);
	});
	const readCandidatesFx = Effect.fn("GameDirectoryCatalog.readCandidatesFx")(function* () {
		const roots: Array<{
			root: string;
			source: "bundled" | "user";
			isDefault: boolean;
		}> = [];
		const defaultRoot = join(bundledRoot, "default");
		if (yield* fileSystem.exists(defaultRoot))
			roots.push({
				root: defaultRoot,
				source: "bundled",
				isDefault: true,
			});
		if (mode === "game") {
			const additional = join(bundledRoot, "additional");
			if (yield* fileSystem.exists(additional)) {
				for (const entry of (yield* fileSystem.readDirectory(additional)).sort())
					roots.push({
						root: join(additional, entry),
						source: "bundled",
						isDefault: false,
					});
			}
			for (const root of yield* readRootsFx())
				roots.push({
					root,
					source: "user",
					isDefault: false,
				});
		}
		const admitted: Candidate[] = [];
		for (const candidate of roots) {
			const directory = yield* provideFx(
				readGameDirectoryFx({
					input: candidate.root,
				}),
			).pipe(
				// An ordinary unreadable registration may be omitted; a compound failure is fatal.
				Effect.catchCause((cause) =>
					Option.isSome(readExactCauseFailureFn(cause))
						? Effect.succeed(undefined)
						: Effect.failCause(cause),
				),
			);
			if (directory === undefined) continue;
			if (
				admitted.some(
					(entry) =>
						entry.source === candidate.source &&
						entry.directory.packageId === directory.packageId,
				)
			)
				return yield* Effect.fail(
					new Error(
						`Multiple ${candidate.source} directories declare game ${directory.packageId}.`,
					),
				);
			admitted.push({
				...candidate,
				directory,
			});
		}
		return admitted;
	});
	const describeFx = Effect.fn("GameDirectoryCatalog.describeFx")(function* (
		entry: Candidate,
		defaultId?: string,
		includeIcon = false,
	) {
		const { directory, source } = entry;
		const titleTranslations = readPackTitleTranslationsFn(directory.config);
		const icon = includeIcon
			? directory.resources.find(
					(resource) =>
						resource.uid === directory.config.resources.icon &&
						resource.type === "artwork",
				)
			: undefined;
		const iconUrl =
			icon === undefined
				? undefined
				: yield* createVisualThumbnailFx(icon.path).pipe(
						Effect.catchCause((cause) =>
							Option.isSome(readExactCauseFailureFn(cause))
								? Effect.succeed(undefined)
								: Effect.failCause(cause),
						),
					);
		return {
			packageId: directory.packageId,
			filename: basename(directory.root),
			contentHash: directory.contentHash,
			title: directory.config.meta.title,
			...(Object.keys(titleTranslations).length === 0
				? {}
				: {
						titleTranslations,
					}),
			version: directory.version,
			serakki: directory.serakki,
			projectRevision: directory.projectRevision,
			source,
			isDefault: entry.isDefault || (source === "user" && directory.packageId === defaultId),
			overridesBundled: false,
			...(iconUrl === undefined
				? {}
				: {
						iconUrl,
					}),
		} satisfies GameDirectoryFileSchema.Type;
	});
	const listFx = operations.withPermits(1)(
		Effect.gen(function* () {
			const entries = yield* readCandidatesFx();
			const defaultId = entries.find((entry) => entry.isDefault)?.directory.packageId;
			return yield* Effect.forEach(entries, (entry) =>
				describeFx(entry, defaultId, true).pipe(
					Effect.map((descriptor) => ({
						...descriptor,
						overridesBundled:
							entry.source === "user" &&
							entries.some(
								(candidate) =>
									candidate.source === "bundled" &&
									candidate.directory.packageId === entry.directory.packageId,
							),
					})),
				),
			);
		}),
	);
	const readFx = Effect.fn("GameDirectoryCatalog.readFx")(
		(packageId: string, consumerId: string) =>
			operations.withPermits(1)(
				Effect.gen(function* () {
					const entries = yield* readCandidatesFx();
					const defaultId = entries.find((entry) => entry.isDefault)?.directory.packageId;
					return yield* Effect.forEach(
						entries.filter((entry) => entry.directory.packageId === packageId),
						(entry) =>
							Effect.gen(function* () {
								const directory = entry.directory;
								const descriptor = yield* describeFx(
									{
										...entry,
										directory,
									},
									defaultId,
								);
								const resourceSessionId = yield* yield* RuntimeIdentityFx;
								sessions.set(resourceSessionId, {
									consumerId,
									resources: new Map(
										directory.resources.map((resource) => [
											resource.uid,
											{
												root: directory.root,
												path: resource.path,
												type: resource.type,
											},
										]),
									),
								});
								return {
									...descriptor,
									overridesBundled:
										entry.source === "user" &&
										entries.some(
											(candidate) =>
												candidate.source === "bundled" &&
												candidate.directory.packageId === packageId,
										),
									config: directory.config,
									resourceSessionId,
									resources: directory.resources.map((resource) => ({
										uid: resource.uid,
										type: resource.type,
										url: `${apiBaseUrl}/media/game?${new URLSearchParams({
											sessionId: resourceSessionId,
											resourceUid: JSON.stringify(resource.uid),
										})}`,
									})),
								} satisfies GameBackend.InstalledFile;
							}),
					);
				}),
			),
	);
	return {
		listFx,
		readFx,
		importFx: Effect.fn("GameDirectoryCatalog.importFx")((root: string) =>
			mode === "mini"
				? Effect.fail(new Error("Mini only plays its bundled game."))
				: operations.withPermits(1)(
						provideFx(
							Effect.gen(function* () {
								const directory = yield* readGameDirectoryFx({
									input: root,
								});
								return yield* filesystemWrite.withLockFx(
									catalogLock,
									Effect.gen(function* () {
										const entries = yield* readCandidatesFx();
										const replaced = new Set(
											entries
												.filter(
													(entry) =>
														entry.source === "user" &&
														entry.directory.packageId ===
															directory.packageId,
												)
												.map((entry) => entry.root),
										);
										const roots = (yield* readRootsFx()).filter(
											(candidate) =>
												!replaced.has(candidate) &&
												candidate !== directory.root,
										);
										yield* writeRootsFx([
											...roots,
											directory.root,
										]);
										const bundled = entries.find(
											(entry) =>
												entry.source === "bundled" &&
												entry.directory.packageId === directory.packageId,
										);
										const descriptor = yield* describeFx(
											{
												directory,
												root: directory.root,
												source: "user",
												isDefault: false,
											},
											entries.find((entry) => entry.isDefault)?.directory
												.packageId,
										);
										return {
											...descriptor,
											overridesBundled: bundled !== undefined,
										};
									}),
								);
							}),
						),
					),
		),
		removeFx: Effect.fn("GameDirectoryCatalog.removeFx")((packageId: string) =>
			mode === "mini"
				? Effect.fail(new Error("Mini only plays its bundled game."))
				: operations.withPermits(1)(
						filesystemWrite.withLockFx(
							catalogLock,
							Effect.gen(function* () {
								const entries = yield* readCandidatesFx();
								const removed = new Set(
									entries
										.filter(
											(entry) =>
												entry.source === "user" &&
												entry.directory.packageId === packageId,
										)
										.map((entry) => entry.root),
								);
								yield* writeRootsFx(
									(yield* readRootsFx()).filter((root) => !removed.has(root)),
								);
							}),
						),
					),
		),
		releaseResourcesFx: (consumerId, ids) =>
			Effect.sync(() => {
				for (const id of ids)
					if (sessions.get(id)?.consumerId === consumerId) sessions.delete(id);
			}),
		releaseConsumerFx: (consumerId) =>
			Effect.sync(() => {
				for (const [id, session] of sessions)
					if (session.consumerId === consumerId) sessions.delete(id);
			}),
		closeFx: Effect.sync(() => sessions.clear()),
		readResourceFn: (sessionId, resourceUid) =>
			sessions.get(sessionId)?.resources.get(resourceUid),
	} satisfies FilesystemGameDirectoryCatalog;
});
