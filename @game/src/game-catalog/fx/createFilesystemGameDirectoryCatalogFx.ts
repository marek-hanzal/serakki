// long-file: 398 lines; one filesystem catalog capability whose root registration, candidate and tutorial admission and resource grants share one operation permit, catalog lock and session map.
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { join } from "node:path";
import { Effect, FileSystem, Option, Path, Semaphore } from "effect";
import { z } from "zod";
import { type GameBackend } from "~/game-catalog/service/GameBackend";
import { readVisualIconFx } from "~/game-config-resource/fx/readVisualIconFx";
import { type GameDirectory } from "~/game-directory/type/GameDirectory";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { cleanupFilesystemPendingFileFx } from "~/filesystem-write/fx/cleanupFilesystemPendingFileFx";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { type FilesystemGameDirectoryCatalog } from "~/game-catalog/service/FilesystemGameDirectoryCatalog";
import type { SerakkiBuildSchema } from "~/edition/schema/SerakkiBuildSchema";
import { readPackTitleTranslationsFn } from "~/pack-translation/fn/readPackTitleTranslationsFn";
import { EngineImage } from "~/engine-worker/service/EngineImage";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
interface Candidate<Value> {
	readonly root: string;
	readonly source: "bundled" | "user";
	readonly isDefault: boolean;
	readonly packageId: string;
	readonly value: Value;
}

export namespace createFilesystemGameDirectoryCatalogFx {
	export interface Props {
		readonly mode: SerakkiBuildSchema.Type["mode"];
		readonly bundledRoot: string;
		readonly apiBaseUrl: string;
		readonly userRoot: string;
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
}: createFilesystemGameDirectoryCatalogFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const image = yield* EngineImage;
	const filesystemWrite = yield* createFilesystemWriteFx();
	const operations = yield* Semaphore.make(1);
	const catalogFile = join(userRoot, "directories.json");
	const catalogLock = join(userRoot, "directories.lock");
	const sessions = new Map<
		string,
		{
			readonly consumerId: string;
			readonly resources: ReadonlyMap<
				number,
				FilesystemGameDirectoryCatalog.ResourceLocation
			>;
		}
	>();
	const provideFx = <A, E>(
		effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path | EngineImage>,
	) =>
		effect.pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
			Effect.provideService(Path.Path, path),
			Effect.provideService(EngineImage, image),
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
	// Admit every root, then keep only the projection this catalog operation needs.
	const readCandidatesFx = Effect.fnUntraced(function* <Value>(
		projectFn: (directory: GameDirectory, source: Candidate<Value>["source"]) => Value,
	) {
		const roots: Pick<Candidate<Value>, "root" | "source" | "isDefault">[] = [];
		const defaultRoot = join(bundledRoot, "default");
		if (yield* fileSystem.exists(defaultRoot))
			roots.push({
				root: defaultRoot,
				source: "bundled",
				isDefault: true,
			});
		if (mode === "game") {
			const packRoot = join(bundledRoot, "pack");
			if (yield* fileSystem.exists(packRoot)) {
				for (const entry of (yield* fileSystem.readDirectory(packRoot)).sort())
					roots.push({
						root: join(packRoot, entry),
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
		const admitted: Candidate<Value>[] = [];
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
						entry.packageId === directory.packageId,
				)
			)
				return yield* Effect.fail(
					new Error(
						`Multiple ${candidate.source} directories declare game ${directory.packageId}.`,
					),
				);
			admitted.push({
				...candidate,
				packageId: directory.packageId,
				value: projectFn(directory, candidate.source),
			});
		}
		return admitted;
	});
	const describeFn = (
		directory: GameDirectory,
		source: Candidate<unknown>["source"],
		isDefault: boolean,
		overridesBundled: boolean,
	): GameDirectoryDescriptor => {
		const titleTranslations = readPackTitleTranslationsFn(directory.config);
		return {
			packageId: directory.packageId,
			contentHash: directory.contentHash,
			title: directory.config.meta.title,
			...(Object.keys(titleTranslations).length === 0
				? {}
				: {
						titleTranslations,
					}),
			version: directory.version,
			serakki: directory.serakki,
			source,
			isDefault,
			overridesBundled,
		};
	};
	const readIconFx = (iconPath: string | undefined) =>
		iconPath === undefined
			? Effect.succeed(undefined)
			: readVisualIconFx(iconPath).pipe(
					Effect.catchCause((cause) =>
						Option.isSome(readExactCauseFailureFn(cause))
							? Effect.succeed(undefined)
							: Effect.failCause(cause),
					),
				);
	const listFx = operations.withPermits(1)(
		Effect.gen(function* () {
			const entries = yield* readCandidatesFx((directory, source) => ({
				descriptor: describeFn(directory, source, false, false),
				iconPath: directory.resources.find(
					(resource) =>
						resource.uid === directory.config.resources.icon &&
						resource.type === "artwork",
				)?.path,
			}));
			const defaultId = entries.find((entry) => entry.isDefault)?.packageId;
			const bundledIds = new Set(
				entries
					.filter(({ source }) => source === "bundled")
					.map(({ packageId }) => packageId),
			);
			const userIds = new Set(
				entries.filter(({ source }) => source === "user").map(({ packageId }) => packageId),
			);
			// A user copy replaces its bundled directory in the listing.
			const listed = entries.filter(
				({ source, packageId }) => source === "user" || !userIds.has(packageId),
			);
			return yield* Effect.forEach(listed, (entry) =>
				Effect.gen(function* () {
					const iconUrl = yield* readIconFx(entry.value.iconPath);
					return {
						...entry.value.descriptor,
						isDefault:
							entry.isDefault ||
							(entry.source === "user" && entry.packageId === defaultId),
						overridesBundled:
							entry.source === "user" && bundledIds.has(entry.packageId),
						...(iconUrl === undefined
							? {}
							: {
									iconUrl,
								}),
					} satisfies GameDirectoryDescriptor;
				}),
			);
		}),
	);
	// Each read grants its consumer one resource session over exactly this admitted directory.
	const grantFx = Effect.fn("GameDirectoryCatalog.grantFx")(function* (
		directory: GameDirectory,
		consumerId: string,
	) {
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
		} satisfies GameBackend.Pack;
	});
	const readFx = Effect.fn("GameDirectoryCatalog.readFx")(
		(packageId: string, consumerId: string) =>
			operations.withPermits(1)(
				Effect.gen(function* () {
					const entries = yield* readCandidatesFx((directory) =>
						directory.packageId === packageId ? directory : undefined,
					);
					const defaultId = entries.find((entry) => entry.isDefault)?.packageId;
					const bundled = entries.find(
						(entry) => entry.packageId === packageId && entry.source === "bundled",
					);
					const selected =
						entries.find(
							(entry) => entry.packageId === packageId && entry.source === "user",
						) ?? bundled;
					if (selected?.value === undefined) return null;
					const { source, value: directory } = selected;
					const descriptor = describeFn(
						directory,
						source,
						selected.isDefault || (source === "user" && packageId === defaultId),
						source === "user" && bundled !== undefined,
					);
					return {
						...descriptor,
						...(yield* grantFx(directory, consumerId)),
					} satisfies GameBackend.InstalledFile;
				}),
			),
	);
	return {
		listFx,
		readFx,
		readTutorialFx: Effect.fn("GameDirectoryCatalog.readTutorialFx")((consumerId: string) =>
			operations.withPermits(1)(
				provideFx(
					readGameDirectoryFx({
						input: join(bundledRoot, "tutorial"),
					}),
				).pipe(Effect.flatMap((directory) => grantFx(directory, consumerId))),
			),
		),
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
										const entries = yield* readCandidatesFx(() => undefined);
										const replaced = new Set(
											entries
												.filter(
													(entry) =>
														entry.source === "user" &&
														entry.packageId === directory.packageId,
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
												entry.packageId === directory.packageId,
										);
										return describeFn(
											directory,
											"user",
											entries.find((entry) => entry.isDefault)?.packageId ===
												directory.packageId,
											bundled !== undefined,
										);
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
								const entries = yield* readCandidatesFx(() => undefined);
								const removed = new Set(
									entries
										.filter(
											(entry) =>
												entry.source === "user" &&
												entry.packageId === packageId,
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
