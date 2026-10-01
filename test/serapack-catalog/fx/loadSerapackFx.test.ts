import { Effect, Exit, Fiber, Scope } from "effect";
import { describe, expect, it, vi } from "vitest";

import { loadSerapackFx } from "~/serapack-catalog/fx/loadSerapackFx";
import { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { testSerapackConfig } from "~test/serapack-support/fx/createTestSerapack";

const createFileFn = (
	packageId: string,
	props: Partial<SerapackStorage.LoadedFile> = {},
): SerapackStorage.LoadedFile => ({
	packageId,
	filename: `${encodeURIComponent(packageId)}.serapack`,
	contentHash: "a".repeat(64),
	title: "Package",
	version: "1.0",
	serakki: SerakkiAppVersion,
	projectRevision: 1,
	config: {
		...testSerapackConfig,
		meta: {
			...testSerapackConfig.meta,
			id: packageId,
		},
	},
	resources: [],
	provenance: {
		type: "community",
	},
	source: "user",
	overridesBundled: true,
	...props,
});

const createStorageFn = (files: ReadonlyArray<SerapackStorage.LoadedFile>): SerapackStorage => ({
	listFx: Effect.die("Unexpected catalog list."),
	readFx: (packageId) => Effect.succeed(files.filter((file) => file.packageId === packageId)),
	removeFx: () => Effect.void,
	openUserDirectoryFx: Effect.void,
});

describe("loadSerapackFx", () => {
	it("loads the exact installed package selected by package identity", async () => {
		const packageId = "package:selected";
		const loaded = await Effect.runPromise(
			Effect.scoped(
				loadSerapackFx({
					packageId,
				}).pipe(
					Effect.provideService(
						SerapackStorage,
						createStorageFn([
							createFileFn(packageId),
						]),
					),
				),
			),
		);

		expect(loaded.descriptor).toMatchObject({
			packageId,
			source: "user",
		});
		expect(loaded.payload.config.meta.id).toBe(packageId);
	});

	it("falls back from an invalid user record to the bundled installation", async () => {
		const packageId = "package:fallback";
		const loaded = await Effect.runPromise(
			Effect.scoped(
				loadSerapackFx({
					packageId,
				}).pipe(
					Effect.provideService(
						SerapackStorage,
						createStorageFn([
							createFileFn(packageId, {
								source: "bundled",
								overridesBundled: false,
								provenance: {
									type: "official",
								},
							}),
							createFileFn(packageId, {
								config: {
									...testSerapackConfig,
									meta: {
										...testSerapackConfig.meta,
										id: "other",
									},
								},
							}),
						]),
					),
				),
			),
		);

		expect(loaded.descriptor).toMatchObject({
			source: "bundled",
			provenance: {
				type: "official",
			},
		});
	});

	it("retains candidate installations until the consumer scope closes, including rejected fallback candidates", async () => {
		const packageId = "package:leased-fallback";
		const scope = Effect.runSync(Scope.make());
		const releaseInstallationsFx = vi.fn(() => Effect.void);
		const files = [
			createFileFn(packageId, {
				installationLeaseId: "bundled-lease",
				source: "bundled",
			}),
			createFileFn(packageId, {
				installationLeaseId: "invalid-user-lease",
				config: {},
			}),
		];
		const loaded = await Effect.runPromise(
			loadSerapackFx({
				packageId,
			}).pipe(
				Effect.provideService(SerapackStorage, {
					...createStorageFn(files),
					releaseInstallationsFx,
				}),
				Effect.provideService(Scope.Scope, scope),
			),
		);
		expect(loaded.descriptor.source).toBe("bundled");
		expect(releaseInstallationsFx).not.toHaveBeenCalled();
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(releaseInstallationsFx).toHaveBeenCalledExactlyOnceWith([
			"bundled-lease",
			"invalid-user-lease",
		]);
	});

	it("releases a native read result that arrives after its consumer was interrupted", async () => {
		const packageId = "package:cancelled-native-read";
		let completeReadFn:
			| ((files: ReadonlyArray<SerapackStorage.LoadedFile>) => void)
			| undefined;
		const releaseInstallationsFx = vi.fn(() => Effect.void);
		const fiber = Effect.runFork(
			Effect.scoped(
				loadSerapackFx({
					packageId,
				}).pipe(
					Effect.provideService(SerapackStorage, {
						...createStorageFn([]),
						releaseInstallationsFx,
						readFx: () =>
							Effect.promise(
								() =>
									new Promise((resolveFn) => {
										completeReadFn = resolveFn;
									}),
							),
					}),
				),
			),
		);
		await vi.waitFor(() => expect(completeReadFn).toBeDefined());
		const interrupted = Effect.runPromise(Fiber.interrupt(fiber));
		if (completeReadFn === undefined) throw new Error("Native read did not start.");
		completeReadFn([
			createFileFn(packageId, {
				installationLeaseId: "late-native-lease",
			}),
		]);
		await interrupted;
		expect(releaseInstallationsFx).toHaveBeenCalledExactlyOnceWith([
			"late-native-lease",
		]);
	});

	it("fails when the requested package is absent", async () => {
		await expect(
			Effect.runPromise(
				Effect.scoped(
					loadSerapackFx({
						packageId: "missing",
					}).pipe(Effect.provideService(SerapackStorage, createStorageFn([]))),
				),
			),
		).rejects.toThrow("Serapack missing is not installed");
	});
});
