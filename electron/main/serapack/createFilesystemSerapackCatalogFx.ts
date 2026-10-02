import { FileSystem } from "effect";
import { Effect, Semaphore } from "effect";
import { dirname, join } from "node:path";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { SerapackLimits } from "~shared/SerapackLimits";
import { ElectronMainError } from "../ElectronMainError";
import { listSerapackFilesFx } from "./listSerapackFilesFx";
import { readSerapackFileFx } from "./readSerapackFileFx";
import { withSerapackFileLockFx } from "./withSerapackFileLockFx";
import { removeUserSerapackFx } from "./removeUserSerapackFx";
import { installSerapackFileFx } from "./installSerapackFileFx";
import { importUserSerapackFx } from "./importUserSerapackFx";
import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import {
	createInstallationStorageFx,
	type InstallationStorage,
} from "./createInstallationStorageFx";

interface SerapackCatalog {
	readonly listFx: Effect.Effect<
		ReadonlyArray<SerakkiElectronApi.SerapackFile>,
		ElectronMainError,
		never
	>;
	readonly readFx: (
		packageId: string,
		consumerId?: string,
	) => Effect.Effect<
		ReadonlyArray<SerakkiElectronApi.SerapackLoadedFile>,
		ElectronMainError,
		never
	>;
	readonly releaseInstallationsFx: (
		consumerId: string,
		leaseIds: ReadonlyArray<string>,
	) => Effect.Effect<void, unknown>;
	readonly releaseConsumerFx: (consumerId: string) => Effect.Effect<void, unknown>;
	readonly startMaintenanceFx: Effect.Effect<void, unknown>;
	readonly closeFx: Effect.Effect<void, unknown>;
	readonly importFx: (
		sourcePath: string,
	) => Effect.Effect<SerakkiElectronApi.SerapackFile, ElectronMainError, never>;
	readonly removeFx: (packageId: string) => Effect.Effect<void, ElectronMainError, never>;
}

export namespace createFilesystemSerapackCatalogFx {
	export interface Props {
		readonly bundledRoot: string;
		readonly runtime: GameRuntimeEnumSchema.Type;
		readonly reportMaintenanceFx?: (
			stats: InstallationStorage.Diagnostics,
		) => Effect.Effect<void, unknown>;
		readonly installationsRoot?: string;
		readonly maxCatalogBytes?: number;
		readonly maxCatalogCandidates?: number;
		readonly userRoot: string;
		readonly fileSystem?: FileSystem.FileSystem;
		readonly verifyProvenanceFx?: readSerapackFileFx.Props["verifyProvenanceFx"];
	}
}

/** Creates one user-preferred catalog over the two well-known package roots. */
export const createFilesystemSerapackCatalogFx = Effect.fn("createFilesystemSerapackCatalogFx")(
	function* ({
		bundledRoot,
		runtime,
		reportMaintenanceFx,
		installationsRoot: requestedInstallationsRoot,
		maxCatalogBytes = SerapackLimits.maxCatalogBytes,
		maxCatalogCandidates = SerapackLimits.maxCatalogCandidates,
		userRoot,
		fileSystem: providedFileSystem,
		verifyProvenanceFx,
	}: createFilesystemSerapackCatalogFx.Props) {
		const installationsRoot =
			requestedInstallationsRoot ?? join(dirname(userRoot), "installed");
		const fileSystem = providedFileSystem ?? (yield* FileSystem.FileSystem);
		const operations = yield* Semaphore.make(1);
		const installations = yield* createInstallationStorageFx({
			installationsRoot,
			catalogOperations: operations,
			reportMaintenanceFx,
			readCurrentHashesFx: (packageId) =>
				Effect.gen(function* () {
					const hashes = new Set<string>();
					for (const [root, source] of [
						[
							bundledRoot,
							"bundled",
						],
						[
							userRoot,
							"user",
						],
					] as const) {
						const files = yield* listSerapackFilesFx({
							root,
							source,
							fileSystem,
							maxCandidates: maxCatalogCandidates / 2,
							maxTotalBytes: maxCatalogBytes / 2,
							requireCompleteScan: true,
							verifyProvenanceFx,
						});
						for (const file of files) {
							if (file.packageId === packageId) hashes.add(file.contentHash);
						}
					}
					return hashes;
				}),
		});
		const withCatalogStorageFx = <Value, Failure>(effect: Effect.Effect<Value, Failure>) =>
			operations
				.withPermits(1)(installations.withStorageFx(effect))
				.pipe(
					Effect.mapError((cause) =>
						cause instanceof ElectronMainError
							? cause
							: new ElectronMainError({
									operation: "coordinate installed Serapack storage",
									cause,
								}),
					),
				);
		const rootBudget = maxCatalogBytes / 2;
		const rootCandidateLimit = maxCatalogCandidates / 2;
		const scanFx = Effect.all(
			{
				bundled: listSerapackFilesFx({
					root: bundledRoot,
					fileSystem,
					maxCandidates: rootCandidateLimit,
					maxTotalBytes: rootBudget,
					source: "bundled",
					verifyProvenanceFx,
					includeIcons: true,
				}),
				user: listSerapackFilesFx({
					root: userRoot,
					fileSystem,
					maxCandidates: rootCandidateLimit,
					maxTotalBytes: rootBudget,
					source: "user",
					verifyProvenanceFx,
					includeIcons: true,
				}),
			},
			{
				concurrency: "unbounded",
			},
		);
		let eligibility:
			| {
					readonly bundled: ReadonlyArray<SerakkiElectronApi.SerapackFile>;
					readonly user: ReadonlyArray<SerakkiElectronApi.SerapackFile>;
			  }
			| undefined;
		const publishScanFn = ({
			bundled,
			user,
		}: {
			readonly bundled: ReadonlyArray<SerakkiElectronApi.SerapackFile>;
			readonly user: ReadonlyArray<SerakkiElectronApi.SerapackFile>;
		}) => {
			const bundledIds = new Set(bundled.map(({ packageId }) => packageId));
			const defaultIds = new Set(
				bundled.filter((file) => file.isDefault).map(({ packageId }) => packageId),
			);
			return [
				...bundled,
				...user.map((file) => ({
					...file,
					overridesBundled: bundledIds.has(file.packageId),
					isDefault: defaultIds.has(file.packageId),
				})),
			];
		};
		const listFx = withCatalogStorageFx(
			scanFx.pipe(
				Effect.tap((files) =>
					Effect.sync(() => {
						eligibility = files;
					}),
				),
				Effect.map(({ bundled, user }) => {
					return publishScanFn({
						bundled,
						user,
					});
				}),
			),
		);
		const readCandidateFx = (root: string, candidateFile: SerakkiElectronApi.SerapackFile) => {
			const { packageId, source } = candidateFile;
			const serapackPath = join(root, candidateFile.filename);
			const readFx = (path: string) =>
				Effect.gen(function* () {
					const file = yield* readSerapackFileFx({
						serapackPath: path,
						fileSystem,
						source,
						verifyProvenanceFx,
					});
					if (file === null) return null;
					if (file.packageId !== packageId) return null;
					const installed = yield* installSerapackFileFx({
						serapackPath: path,
						expectedPackageId: packageId,
						installationsRoot,
						runtime,
					});
					if (installed.contentHash !== file.contentHash) return null;
					return {
						...file,
						provenance: installed.provenance,
						config: installed.config,
						resources: installed.resources.map((resource) => ({
							uid: resource.uid,
							type: resource.type,
							url: `serakki://app/game/resource?packageId=${encodeURIComponent(JSON.stringify(packageId))}&contentHash=${installed.contentHash}&resourceUid=${encodeURIComponent(JSON.stringify(resource.uid))}`,
						})),
					} satisfies SerakkiElectronApi.SerapackLoadedFile;
				});
			const candidate =
				source === "user"
					? withSerapackFileLockFx(
							{
								serapackPath,
								fileSystem,
							},
							readFx,
						)
					: readFx(serapackPath);
			return candidate.pipe(
				Effect.match({
					onFailure: () => null,
					onSuccess: (file) => file,
				}),
			);
		};
		const readFx: SerapackCatalog["readFx"] = Effect.fn("FilesystemSerapackCatalog.readFx")(
			(packageId, consumerId) =>
				withCatalogStorageFx(
					Effect.gen(function* () {
						if (eligibility === undefined) eligibility = yield* scanFx;
						const scanned = eligibility;
						const bundledCandidate = scanned.bundled.find(
							(file) => file.packageId === packageId,
						);
						const userCandidate = scanned.user.find(
							(file) => file.packageId === packageId,
						);
						const [bundled, user] = yield* Effect.all(
							[
								bundledCandidate !== undefined
									? readCandidateFx(bundledRoot, bundledCandidate)
									: Effect.succeed(null),
								userCandidate !== undefined
									? readCandidateFx(userRoot, userCandidate)
									: Effect.succeed(null),
							],
							{
								concurrency: "unbounded",
							},
						);
						const files = [
							...(bundled === null
								? []
								: [
										bundled,
									]),
							...(user === null
								? []
								: [
										{
											...user,
											overridesBundled: bundled !== null,
											isDefault: bundled?.isDefault ?? false,
										},
									]),
						];
						if (consumerId === undefined) return files;
						const leaseIds: string[] = [];
						return yield* Effect.forEach(files, (file) =>
							Effect.gen(function* () {
								const installationLeaseId = yield* installations.pinFx(
									consumerId,
									file.packageId,
									file.contentHash,
								);
								leaseIds.push(installationLeaseId);
								return {
									...file,
									installationLeaseId,
								};
							}),
						).pipe(
							Effect.onError(() =>
								installations.releaseFx(consumerId, leaseIds).pipe(Effect.ignore),
							),
						);
					}),
				),
		);
		return {
			listFx,
			readFx,
			releaseInstallationsFx: (consumerId, leaseIds) =>
				withCatalogStorageFx(installations.releaseFx(consumerId, leaseIds)).pipe(
					Effect.tap(() => installations.requestMaintenanceFx()),
				),
			releaseConsumerFx: (consumerId) =>
				withCatalogStorageFx(installations.releaseConsumerFx(consumerId)).pipe(
					Effect.tap(() => installations.requestMaintenanceFx()),
				),
			startMaintenanceFx: installations.startMaintenanceFx(),
			closeFx: installations.closeFx(),
			importFx: Effect.fn("FilesystemSerapackCatalog.importFx")((sourcePath) =>
				withCatalogStorageFx(
					Effect.gen(function* () {
						const { bundled } = yield* scanFx;
						const file = yield* importUserSerapackFx({
							fileSystem,
							sourcePath,
							stagingRoot: installationsRoot,
							userRoot,
							runtime,
						}).pipe(
							Effect.mapError(
								(cause) =>
									new ElectronMainError({
										operation: "import user Serapack",
										cause,
									}),
							),
						);
						eligibility = undefined;
						yield* installations.requestMaintenanceFx();
						const bundledIdentity = bundled.find(
							({ packageId }) => packageId === file.packageId,
						);
						return {
							...file,
							overridesBundled: bundledIdentity !== undefined,
							isDefault: bundledIdentity?.isDefault ?? false,
						};
					}),
				),
			),
			removeFx: Effect.fn("FilesystemSerapackCatalog.removeFx")((packageId) =>
				withCatalogStorageFx(
					removeUserSerapackFx({
						root: userRoot,
						fileSystem,
						packageId,
					}).pipe(Effect.tap(() => installations.requestMaintenanceFx())),
				),
			),
		} satisfies SerapackCatalog;
	},
);
