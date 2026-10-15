import { Effect, Exit, Fiber, Scope } from "effect";
import { describe, expect, it, vi } from "vitest";

import { loadGameDirectoryFx } from "~/game-catalog/fx/loadGameDirectoryFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";

vi.mock("~/application-build/constant/SerakkiBuild", () => ({
	SerakkiBuild: {
		SERAKKI_MODE: "mini",
	},
}));

const createFileFn = (
	packageId: string,
	props: Partial<GameDirectoryStorage.InstalledFile> = {},
): GameDirectoryStorage.InstalledFile => ({
	packageId,
	filename: `${encodeURIComponent(packageId)}.directory`,
	contentHash: "a".repeat(64),
	title: "Package",
	runtime: "mini" as const,
	version: "1.0",
	serakki: SerakkiAppVersion,
	projectRevision: 1,
	config: {
		...testGameDirectoryConfig,
		meta: {
			...testGameDirectoryConfig.meta,
			id: packageId,
		},
	},
	resources: [],
	source: "user",
	overridesBundled: true,
	...props,
});

const createStorageFn = (
	files: ReadonlyArray<GameDirectoryStorage.InstalledFile>,
): GameDirectoryStorage => ({
	listFx: Effect.die("Unexpected catalog list."),
	readFx: (packageId) => Effect.succeed(files.filter((file) => file.packageId === packageId)),
	removeFx: () => Effect.void,
});

describe("loadGameDirectoryFx", () => {
	it("rejects Game content supplied by an alternative host and releases its native lease", async () => {
		const packageId = "package:game-in-mini";
		const releaseResourcesFx = vi.fn(() => Effect.void);
		const file = createFileFn(packageId, {
			resourceSessionId: "rejected-game-lease",
			config: {
				...testGameDirectoryConfig,
				meta: {
					...testGameDirectoryConfig.meta,
					id: packageId,
					runtime: "game",
				},
			},
		});
		await expect(
			Effect.runPromise(
				Effect.scoped(
					loadGameDirectoryFx({
						packageId,
					}).pipe(
						Effect.provideService(GameDirectoryStorage, {
							...createStorageFn([
								file,
							]),
							releaseResourcesFx,
						}),
					),
				),
			),
		).rejects.toThrow("requires the Game runtime");
		expect(releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
			"rejected-game-lease",
		]);
	});

	it("loads the exact installed package selected by package identity", async () => {
		const packageId = "package:selected";
		const loaded = await Effect.runPromise(
			Effect.scoped(
				loadGameDirectoryFx({
					packageId,
				}).pipe(
					Effect.provideService(
						GameDirectoryStorage,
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

	it("falls back from a Game user override to Mini content in the bundled installation", async () => {
		const packageId = "package:runtime-fallback";
		const loaded = await Effect.runPromise(
			Effect.scoped(
				loadGameDirectoryFx({
					packageId,
				}).pipe(
					Effect.provideService(
						GameDirectoryStorage,
						createStorageFn([
							createFileFn(packageId, {
								source: "bundled",
								overridesBundled: false,
							}),
							createFileFn(packageId, {
								config: {
									...testGameDirectoryConfig,
									meta: {
										...testGameDirectoryConfig.meta,
										id: packageId,
										runtime: "game",
									},
								},
							}),
						]),
					),
				),
			),
		);
		expect(loaded.descriptor.source).toBe("bundled");
		expect(loaded.payload.config.meta.runtime).toBe("mini");
	});

	it("falls back from an invalid user record to the bundled installation", async () => {
		const packageId = "package:fallback";
		const loaded = await Effect.runPromise(
			Effect.scoped(
				loadGameDirectoryFx({
					packageId,
				}).pipe(
					Effect.provideService(
						GameDirectoryStorage,
						createStorageFn([
							createFileFn(packageId, {
								source: "bundled",
								overridesBundled: false,
							}),
							createFileFn(packageId, {
								config: {
									...testGameDirectoryConfig,
									meta: {
										...testGameDirectoryConfig.meta,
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
		});
	});

	it("retains candidate installations until the consumer scope closes, including rejected fallback candidates", async () => {
		const packageId = "package:leased-fallback";
		const scope = Effect.runSync(Scope.make());
		const releaseResourcesFx = vi.fn(() => Effect.void);
		const files = [
			createFileFn(packageId, {
				resourceSessionId: "bundled-lease",
				source: "bundled",
			}),
			createFileFn(packageId, {
				resourceSessionId: "invalid-user-lease",
				config: {},
			}),
		];
		const loaded = await Effect.runPromise(
			loadGameDirectoryFx({
				packageId,
			}).pipe(
				Effect.provideService(GameDirectoryStorage, {
					...createStorageFn(files),
					releaseResourcesFx,
				}),
				Effect.provideService(Scope.Scope, scope),
			),
		);
		expect(loaded.descriptor.source).toBe("bundled");
		expect(releaseResourcesFx).not.toHaveBeenCalled();
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
			"bundled-lease",
			"invalid-user-lease",
		]);
	});

	it("releases a native read result that arrives after its consumer was interrupted", async () => {
		const packageId = "package:cancelled-native-read";
		let completeReadFn:
			| ((files: ReadonlyArray<GameDirectoryStorage.InstalledFile>) => void)
			| undefined;
		const releaseResourcesFx = vi.fn(() => Effect.void);
		const fiber = Effect.runFork(
			Effect.scoped(
				loadGameDirectoryFx({
					packageId,
				}).pipe(
					Effect.provideService(GameDirectoryStorage, {
						...createStorageFn([]),
						releaseResourcesFx,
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
				resourceSessionId: "late-native-lease",
			}),
		]);
		await interrupted;
		expect(releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
			"late-native-lease",
		]);
	});

	it("fails when the requested package is absent", async () => {
		await expect(
			Effect.runPromise(
				Effect.scoped(
					loadGameDirectoryFx({
						packageId: "missing",
					}).pipe(Effect.provideService(GameDirectoryStorage, createStorageFn([]))),
				),
			),
		).rejects.toThrow(/missing/);
	});
});
