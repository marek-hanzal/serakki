import { randomUUID } from "node:crypto";
import type { Dir, Stats } from "node:fs";
import {
	lstat,
	mkdir,
	opendir,
	readFile,
	realpath,
	rename,
	rm,
	unlink,
	writeFile,
} from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { Clock, Effect, Exit, FiberHandle, Scope, Semaphore } from "effect";
import { z } from "zod";
import { match } from "ts-pattern";

import { SerapackLimits } from "~shared/SerapackLimits";

import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import type { FilesystemWrite } from "~/filesystem-write/service/FilesystemWrite";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { InstallationSchema } from "./schema/InstallationSchema";

const UUID = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
const importName = new RegExp(`^\\.import-${UUID}$`);
const reclaimName = new RegExp(`^\\.reclaim-${UUID}$`);
const pendingName = new RegExp(`^\\.[a-f0-9]{64}\\.${UUID}\\.pending$`);
const ownerName = new RegExp(`^([1-9][0-9]*)\\.${UUID}\\.json$`);
const contentHash = /^[a-f0-9]{64}$/;
const retentionMs = 24 * 60 * 60 * 1_000;
const OwnerSchema = z
	.object({
		pid: z.number().int().positive(),
		paths: z.array(z.string()),
	})
	.strict();

const classifyEntryFn = (name: string, topLevel: boolean) => {
	if (topLevel) {
		if (reclaimName.test(name)) return "quarantine";
		if (importName.test(name)) return "staging";
		return name.startsWith(".") ? "unknown" : "package";
	}
	if (pendingName.test(name)) return "staging";
	return contentHash.test(name) ? "installation" : "unknown";
};

export interface InstallationStorage {
	readonly withStorageFx: <Value, Failure, Requirements>(
		effect: Effect.Effect<Value, Failure, Requirements>,
	) => Effect.Effect<Value, unknown, Requirements>;
	readonly pinFx: (
		consumerId: string,
		packageId: string,
		hash: string,
	) => Effect.Effect<string, unknown>;
	readonly releaseFx: (
		consumerId: string,
		leaseIds: ReadonlyArray<string>,
	) => Effect.Effect<void, unknown>;
	readonly releaseConsumerFx: (consumerId: string) => Effect.Effect<void, unknown>;
	readonly runMaintenanceFx: () => Effect.Effect<InstallationStorage.Diagnostics, unknown>;
	readonly startMaintenanceFx: () => Effect.Effect<void, unknown>;
	readonly requestMaintenanceFx: () => Effect.Effect<void>;
	readonly closeFx: () => Effect.Effect<void, unknown>;
}

export namespace InstallationStorage {
	export interface Diagnostics {
		readonly inspected: number;
		readonly removed: number;
		readonly skipped: number;
		readonly failures: number;
		/** Manifest resource sizes, excluding metadata and filesystem allocation. */
		readonly estimatedBytesRemoved: number;
	}
}

export namespace createInstallationStorageFx {
	export interface Props {
		readonly installationsRoot: string;
		readonly readCurrentHashesFx: (
			packageId: string,
		) => Effect.Effect<ReadonlySet<string>, unknown>;
		readonly filesystemWrite?: FilesystemWrite;
		readonly catalogOperations?: Semaphore.Semaphore;
		readonly reportMaintenanceFx?: (
			stats: InstallationStorage.Diagnostics,
		) => Effect.Effect<void, unknown>;
	}
}

const ioFx = <Value>(operationFn: () => Promise<Value>) =>
	Effect.tryPromise({
		try: operationFn,
		catch: (cause) => cause,
	}).pipe(Effect.uninterruptible);
const isMissingFn = (cause: unknown) =>
	typeof cause === "object" && cause !== null && "code" in cause && cause.code === "ENOENT";
const closeDirectoryFx = (directory: Dir | undefined) =>
	directory === undefined ? Effect.void : ioFx(() => directory.close()).pipe(Effect.ignore);

const readBoundedJsonFx = (path: string, maxBytes: number) =>
	ioFx(async () => {
		const stats = await lstat(path);
		if (!stats.isFile() || stats.isSymbolicLink() || stats.size > maxBytes)
			throw new Error("Installation metadata is not a bounded regular file.");
		const value: unknown = JSON.parse(await readFile(path, "utf8"));
		return value;
	});
const readInstallationFx = (path: string) =>
	readBoundedJsonFx(
		join(path, "installation.json"),
		SerapackLimits.maxConfigBytes + SerapackLimits.maxManifestBytes,
	).pipe(
		Effect.flatMap((value) =>
			Effect.try({
				try: () => InstallationSchema.parse(value),
				catch: (cause) => cause,
			}),
		),
	);

/** Owns exact native installation leases and bounded, serialized retirement. */
export const createInstallationStorageFx = Effect.fn("createInstallationStorageFx")(function* ({
	installationsRoot,
	readCurrentHashesFx,
	filesystemWrite: requestedFilesystemWrite,
	reportMaintenanceFx,
	catalogOperations,
}: createInstallationStorageFx.Props) {
	const filesystemWrite = requestedFilesystemWrite ?? (yield* createFilesystemWriteFx());
	const requestedRoot = resolve(installationsRoot);
	yield* ioFx(() =>
		mkdir(requestedRoot, {
			recursive: true,
		}),
	);
	const root = yield* ioFx(() => realpath(requestedRoot));
	const lock = join(root, ".maintenance.lock");
	const ownersRoot = join(root, ".owners");
	const ownerId = yield* Effect.sync(randomUUID);
	const ownerPath = join(ownersRoot, `${process.pid}.${ownerId}.json`);
	const leases = new Map<
		string,
		{
			readonly consumerId: string;
			readonly path: string;
		}
	>();
	let rootDirectory: Dir | undefined;
	let packageDirectory: Dir | undefined;
	let packagePath: string | undefined;
	let closed = false;
	let started = false;
	const scope = yield* Scope.make();
	const maintenanceOperations = yield* Semaphore.make(1);
	const requestHandle = yield* FiberHandle.make<void, never>().pipe(
		Effect.provideService(Scope.Scope, scope),
	);
	const withStorageFx: InstallationStorage["withStorageFx"] = (effect) =>
		filesystemWrite.withLockFx(lock, effect);
	const assertRootFx = () =>
		ioFx(async () => {
			const stats = await lstat(requestedRoot);
			if (
				!stats.isDirectory() ||
				stats.isSymbolicLink() ||
				(await realpath(requestedRoot)) !== root
			)
				throw new Error("Installation storage root changed.");
		});
	const isContainedDirectoryFx = (path: string) =>
		ioFx(async () => {
			const stats = await lstat(path);
			if (!stats.isDirectory() || stats.isSymbolicLink() || (await realpath(path)) !== path)
				return undefined;
			if (dirname(path) !== root) {
				const parent = await lstat(dirname(path));
				if (
					!parent.isDirectory() ||
					parent.isSymbolicLink() ||
					(await realpath(dirname(path))) !== dirname(path)
				)
					return undefined;
			}
			return stats;
		});
	const persistLeasesFx = (
		next: ReadonlyMap<
			string,
			{
				readonly consumerId: string;
				readonly path: string;
			}
		>,
	) =>
		ioFx(async () => {
			await mkdir(ownersRoot, {
				recursive: true,
			});
			const stats = await lstat(ownersRoot);
			if (
				!stats.isDirectory() ||
				stats.isSymbolicLink() ||
				(await realpath(ownersRoot)) !== ownersRoot
			)
				throw new Error("Installation lease directory changed.");
			try {
				const markerStats = await lstat(ownerPath);
				if (!markerStats.isFile() || markerStats.isSymbolicLink())
					throw new Error("Installation lease marker changed.");
			} catch (cause) {
				if (!isMissingFn(cause)) throw cause;
			}
			await writeFile(
				ownerPath,
				JSON.stringify({
					pid: process.pid,
					paths: [
						...new Set(
							[
								...next.values(),
							].map((lease) => lease.path),
						),
					],
				}),
				"utf8",
			);
		});
	yield* withStorageFx(
		Effect.gen(function* () {
			yield* assertRootFx();
			yield* persistLeasesFx(leases);
		}),
	);
	const clearRetirementFx = (path: string) =>
		ioFx(() => unlink(join(path, ".retired-at"))).pipe(
			Effect.catch((cause) => (isMissingFn(cause) ? Effect.void : Effect.fail(cause))),
		);
	const pinFx: InstallationStorage["pinFx"] = (consumerId, packageId, hash) =>
		withStorageFx(
			Effect.gen(function* () {
				yield* assertRootFx();
				if (closed || !contentHash.test(hash))
					return yield* Effect.fail(new Error("Installation lease cannot be acquired."));
				const path = join(encodeGameProjectFileStemFn(packageId), hash);
				const target = join(root, path);
				if ((yield* isContainedDirectoryFx(target)) === undefined)
					return yield* Effect.fail(
						new Error("Installation lease target is not a native directory."),
					);
				const installation = yield* readInstallationFx(target);
				if (
					installation.packageId !== packageId ||
					installation.contentHash !== hash ||
					installation.config.meta.id !== packageId
				)
					return yield* Effect.fail(
						new Error("Installation lease identity does not match."),
					);
				// Retirement failure must reject before publishing a lease the caller cannot release.
				yield* clearRetirementFx(target);
				const id = yield* Effect.sync(randomUUID);
				const next = new Map(leases).set(id, {
					consumerId,
					path,
				});
				yield* persistLeasesFx(next);
				leases.set(id, {
					consumerId,
					path,
				});
				return id;
			}),
		);
	const releaseFx: InstallationStorage["releaseFx"] = (consumerId, leaseIds) =>
		withStorageFx(
			Effect.gen(function* () {
				yield* assertRootFx();
				const next = new Map(leases);
				for (const id of leaseIds)
					if (next.get(id)?.consumerId === consumerId) next.delete(id);
				yield* persistLeasesFx(next);
				for (const id of leases.keys()) if (!next.has(id)) leases.delete(id);
			}),
		);
	const releaseConsumerFx: InstallationStorage["releaseConsumerFx"] = (consumerId) =>
		Effect.suspend(() =>
			releaseFx(consumerId, [
				...leases.keys(),
			]),
		);
	const readLiveOwnerFx = (name: string) =>
		Effect.gen(function* () {
			const match = ownerName.exec(name);
			if (match === null)
				return yield* Effect.fail(new Error("Unrecognized installation owner marker."));
			const markerPath = join(ownersRoot, name);
			const dead = yield* Effect.sync(() => {
				try {
					process.kill(Number(match[1]), 0);
					return false;
				} catch (cause) {
					return (
						typeof cause === "object" &&
						cause !== null &&
						"code" in cause &&
						cause.code === "ESRCH"
					);
				}
			});
			if (dead) {
				yield* ioFx(async () => {
					const stats = await lstat(markerPath);
					if (!stats.isFile() || stats.isSymbolicLink())
						throw new Error("Installation dead-owner marker is not a regular file.");
					await unlink(markerPath);
				});
				return undefined;
			}
			const value = yield* readBoundedJsonFx(markerPath, SerapackLimits.maxManifestBytes);
			const owner = yield* Effect.try({
				try: () => OwnerSchema.parse(value),
				catch: (cause) => cause,
			});
			if (owner.pid !== Number(match[1]))
				return yield* Effect.fail(new Error("Installation owner PID does not match."));
			for (const path of owner.paths) {
				if (
					path !== relative(root, resolve(root, path)) ||
					path.startsWith("..") ||
					path.split(/[\\/]/).length !== 2 ||
					!contentHash.test(basename(path))
				)
					return yield* Effect.fail(
						new Error("Installation owner path is not contained."),
					);
			}
			return {
				foreign: markerPath !== ownerPath,
				paths: owner.paths,
			};
		});
	// Unknown or unreadable ownership blocks deletion; a live PID never expires by age.
	const readProtectedPathsFx = () =>
		Effect.gen(function* () {
			const ownerStats = yield* ioFx(() => lstat(ownersRoot));
			if (
				!ownerStats.isDirectory() ||
				ownerStats.isSymbolicLink() ||
				(yield* ioFx(() => realpath(ownersRoot))) !== ownersRoot
			)
				return yield* Effect.fail(new Error("Installation ownership directory changed."));
			return yield* Effect.acquireUseRelease(
				ioFx(() => opendir(ownersRoot)),
				(directory) =>
					Effect.gen(function* () {
						const protectedPaths = new Set(
							[
								...leases.values(),
							].map((lease) => lease.path),
						);
						let inspected = 0;
						let foreignOwner = false;
						while (inspected < 32) {
							yield* Effect.yieldNow;
							const entry = yield* ioFx(() => directory.read());
							if (entry === null)
								return {
									protectedPaths,
									inspected,
									foreignOwner,
								};
							inspected += 1;
							if (!entry.isFile())
								return yield* Effect.fail(
									new Error("Installation ownership is not fully readable."),
								);
							const owner = yield* readLiveOwnerFx(entry.name);
							if (owner === undefined) continue;
							foreignOwner ||= owner.foreign;
							for (const path of owner.paths) protectedPaths.add(path);
						}
						return yield* Effect.fail(
							new Error(
								"Installation ownership exceeded the bounded inspection budget.",
							),
						);
					}),
				closeDirectoryFx,
			);
		});
	const detachDirectoryFx = (path: string, observed: Stats) =>
		Effect.gen(function* () {
			yield* assertRootFx();
			const current = yield* isContainedDirectoryFx(path);
			if (
				current === undefined ||
				current.dev !== observed.dev ||
				current.ino !== observed.ino
			)
				return undefined;
			const reclaim =
				reclaimName.test(basename(path)) && dirname(path) === root
					? path
					: join(root, `.reclaim-${yield* Effect.sync(randomUUID)}`);
			if (reclaim !== path) yield* ioFx(() => rename(path, reclaim));
			return {
				path: reclaim,
				stats: current,
				estimatedBytes: 0,
			};
		});
	const retireInstallationFx = (
		path: string,
		stats: Stats,
		protectedPaths: ReadonlySet<string>,
		now: number,
	) =>
		Effect.gen(function* () {
			const installation = yield* readInstallationFx(path);
			if (
				installation.contentHash !== basename(path) ||
				encodeGameProjectFileStemFn(installation.packageId) !== basename(dirname(path)) ||
				installation.config.meta.id !== installation.packageId
			)
				return undefined;
			const currentHashes = yield* readCurrentHashesFx(installation.packageId);
			if (
				currentHashes.has(installation.contentHash) ||
				protectedPaths.has(relative(root, path))
			) {
				yield* clearRetirementFx(path);
				return undefined;
			}
			const retiredPath = join(path, ".retired-at");
			const retiredAt = yield* ioFx(async () => {
				try {
					const retiredStats = await lstat(retiredPath);
					if (
						!retiredStats.isFile() ||
						retiredStats.isSymbolicLink() ||
						retiredStats.size > 32
					)
						return undefined;
					const text = await readFile(retiredPath, "utf8");
					const value = Number(text);
					if (/^(0|[1-9][0-9]*)$/.test(text) && Number.isSafeInteger(value)) return value;
					// A crash can leave an empty or partial stamp; restart its grace conservatively.
					await writeFile(retiredPath, String(now));
					return now;
				} catch (cause) {
					if (!isMissingFn(cause)) throw cause;
					await writeFile(retiredPath, String(now), {
						flag: "wx",
					});
					return now;
				}
			});
			if (retiredAt === undefined || now - retiredAt < retentionMs) return undefined;
			// Catalog truth is re-read at deletion under the same cross-process guard.
			if (
				(yield* readCurrentHashesFx(installation.packageId)).has(installation.contentHash)
			) {
				yield* clearRetirementFx(path);
				return undefined;
			}
			const detached = yield* detachDirectoryFx(path, stats);
			if (detached === undefined) return undefined;
			return {
				...detached,
				estimatedBytes: installation.resources.reduce(
					(total, resource) => total + resource.size,
					0,
				),
			};
		});

	const runMaintenanceFx: InstallationStorage["runMaintenanceFx"] = () =>
		maintenanceOperations.withPermits(1)(
			Effect.gen(function* () {
				const diagnostics = {
					inspected: 0,
					removed: 0,
					skipped: 0,
					failures: 0,
					estimatedBytesRemoved: 0,
				};
				const detached: Array<{
					readonly path: string;
					readonly stats: Stats;
					readonly estimatedBytes: number;
				}> = [];
				let installationCandidates = 0;
				const inspectFx = withStorageFx(
					Effect.gen(function* () {
						if (closed) return;
						yield* assertRootFx();
						const ownership = yield* readProtectedPathsFx();
						diagnostics.inspected = ownership.inspected;
						if (ownership.foreignOwner) {
							diagnostics.skipped = ownership.inspected;
							return;
						}
						const now = yield* Clock.currentTimeMillis;
						rootDirectory ??= yield* ioFx(() => opendir(root));
						while (
							diagnostics.inspected < 32 &&
							detached.length < 4 &&
							installationCandidates < 4
						) {
							yield* Effect.yieldNow;
							const directory = packageDirectory ?? rootDirectory;
							const entry = yield* ioFx(() => directory.read());
							if (entry === null) {
								yield* closeDirectoryFx(directory);
								if (packageDirectory !== undefined) {
									packageDirectory = undefined;
									packagePath = undefined;
									continue;
								}
								rootDirectory = undefined;
								break;
							}
							diagnostics.inspected += 1;
							const path = join(packagePath ?? root, entry.name);
							const inspectEntryFx = Effect.gen(function* () {
								if (!entry.isDirectory() || entry.isSymbolicLink())
									return undefined;
								const stats = yield* isContainedDirectoryFx(path);
								if (stats === undefined) return undefined;
								return yield* match(
									classifyEntryFn(entry.name, packageDirectory === undefined),
								)
									.with("quarantine", () => detachDirectoryFx(path, stats))
									.with("staging", () =>
										now - Math.max(stats.birthtimeMs, stats.mtimeMs) <
										retentionMs
											? Effect.succeed(undefined)
											: detachDirectoryFx(path, stats),
									)
									.with("package", () =>
										Effect.gen(function* () {
											packageDirectory = yield* ioFx(() => opendir(path));
											packagePath = path;
											return undefined;
										}),
									)
									.with("installation", () =>
										Effect.gen(function* () {
											installationCandidates += 1;
											return yield* retireInstallationFx(
												path,
												stats,
												ownership.protectedPaths,
												now,
											);
										}),
									)
									.with("unknown", () => Effect.succeed(undefined))
									.exhaustive();
							});
							const target = yield* inspectEntryFx.pipe(
								Effect.catch(() =>
									Effect.gen(function* () {
										diagnostics.failures += 1;
										yield* Effect.logWarning(
											`Installation housekeeping skipped ${relative(root, path)}; retrying on a later pass.`,
										);
										return undefined;
									}),
								),
							);
							if (target === undefined) diagnostics.skipped += 1;
							else detached.push(target);
						}
					}),
				);
				// Foreground catalog work takes its local permit before the cross-process guard.
				yield* catalogOperations?.withPermits(1)(inspectFx) ?? inspectFx;
				// Quarantined directories have no resource identity; slow removal owns no foreground guard.
				for (const target of detached) {
					yield* Effect.yieldNow;
					yield* Effect.gen(function* () {
						yield* assertRootFx();
						const current = yield* isContainedDirectoryFx(target.path);
						if (
							current === undefined ||
							current.dev !== target.stats.dev ||
							current.ino !== target.stats.ino
						) {
							diagnostics.skipped += 1;
							return;
						}
						yield* ioFx(() =>
							rm(target.path, {
								recursive: true,
								force: false,
							}),
						);
						diagnostics.removed += 1;
						diagnostics.estimatedBytesRemoved += target.estimatedBytes;
					}).pipe(
						Effect.catch(() =>
							Effect.gen(function* () {
								diagnostics.failures += 1;
								diagnostics.skipped += 1;
								yield* Effect.logWarning(
									`Installation housekeeping could not remove ${relative(root, target.path)}; retrying on a later pass.`,
								);
							}),
						),
					);
				}
				return diagnostics;
			}),
		);
	const maintenanceFx = () =>
		runMaintenanceFx().pipe(
			Effect.flatMap((stats) => reportMaintenanceFx?.(stats) ?? Effect.void),
			Effect.catch(() =>
				Effect.logWarning("Installation housekeeping could not complete; retrying later."),
			),
		);
	const startMaintenanceFx: InstallationStorage["startMaintenanceFx"] = () =>
		Effect.gen(function* () {
			if (started || closed) return;
			started = true;
			yield* Effect.forkIn(
				Effect.gen(function* () {
					yield* Effect.sleep("30 seconds");
					while (!closed) {
						yield* maintenanceFx();
						yield* Effect.sleep("10 minutes");
					}
				}),
				scope,
			);
		});
	const requestMaintenanceFx: InstallationStorage["requestMaintenanceFx"] = () =>
		Effect.gen(function* () {
			if (!started || closed) return;
			yield* FiberHandle.run(
				requestHandle,
				Effect.sleep("1 second").pipe(Effect.andThen(maintenanceFx())),
			);
		});
	const closeFx: InstallationStorage["closeFx"] = () =>
		Effect.gen(function* () {
			closed = true;
			yield* Scope.close(scope, Exit.void);
			yield* maintenanceOperations.withPermits(1)(
				withStorageFx(
					Effect.gen(function* () {
						yield* closeDirectoryFx(packageDirectory);
						yield* closeDirectoryFx(rootDirectory);
						packageDirectory = undefined;
						rootDirectory = undefined;
						if (leases.size === 0)
							yield* ioFx(() => unlink(ownerPath)).pipe(
								Effect.catch((cause) =>
									isMissingFn(cause) ? Effect.void : Effect.fail(cause),
								),
							);
					}),
				),
			);
		});
	return {
		withStorageFx,
		pinFx,
		releaseFx,
		releaseConsumerFx,
		runMaintenanceFx,
		startMaintenanceFx,
		requestMaintenanceFx,
		closeFx,
	} satisfies InstallationStorage;
});
