// long-file: 263 lines; loadGameDirectoryFx scenarios on one synthetic storage: invalid host config, override and fallback choice, lease retention, and late native read release.
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import { Cause, Effect, Exit, Fiber, Logger, Scope } from "effect";
import { describe, expect, it, vi } from "vitest";

import { loadGameDirectoryFx } from "~/game-catalog/fx/loadGameDirectoryFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";

const createFileFn = (
	packageId: string,
	props: Partial<GameDirectoryStorage.InstalledFile> = {},
): GameDirectoryStorage.InstalledFile => ({
	packageId,
	resourceSessionId: "test-resource-session",
	contentHash: "a".repeat(64),
	title: "Package",
	version: "1.0",
	serakki: SerakkiAppVersion,
	config: compileGameConfigFn({
		...testGameDirectoryConfig,
		meta: {
			...testGameDirectoryConfig.meta,
			id: packageId,
		},
	}),
	resources: [],
	source: "user",
	overridesBundled: true,
	...props,
});

const createStorageFn = (
	files: ReadonlyArray<GameDirectoryStorage.InstalledFile>,
): GameDirectoryStorage => ({
	...UnusedGameDirectoryStorage,
	listFx: Effect.die("Unexpected catalog list."),
	readFx: (packageId) => Effect.succeed(files.filter((file) => file.packageId === packageId)),
	removeFx: () => Effect.void,
});

describe("loadGameDirectoryFx", () => {
	it("rejects an invalid host config and releases its resource session", async () => {
		const packageId = "package:invalid-host-config";
		const releaseResourcesFx = vi.fn(() => Effect.void);
		const file = createFileFn(packageId, {
			resourceSessionId: "rejected-config-session",
			config: compileGameConfigFn({
				...testGameDirectoryConfig,
				meta: {
					...testGameDirectoryConfig.meta,
					id: "another-package",
				},
			}),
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
		).rejects.toThrow("is not registered");
		expect(releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
			"rejected-config-session",
		]);
	});

	it("prefers the valid user override over the bundled installation", async () => {
		const packageId = "package:user-override";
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
								config: compileGameConfigFn({
									...testGameDirectoryConfig,
									meta: {
										...testGameDirectoryConfig.meta,
										id: packageId,
										title: "User override",
									},
								}),
							}),
						]),
					),
				),
			),
		);
		expect(loaded.descriptor.source).toBe("user");
		expect(loaded.payload.config.meta.title).toBe("User override");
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
								config: compileGameConfigFn({
									...testGameDirectoryConfig,
									meta: {
										...testGameDirectoryConfig.meta,
										id: "other",
									},
								}),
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

	it("retains all candidate leases until closure and preserves defects in release Cause", async () => {
		const packageId = "package:leased-fallback";
		const unavailable = new Error("Release unavailable");
		const capturedWarning = vi.fn();
		const logger = Logger.make((event) => {
			if (
				event.logLevel === "Warn" &&
				Array.isArray(event.message) &&
				event.message.length === 1 &&
				event.message[0] === "Game resource session release failed." &&
				event.cause.reasons.length === 1 &&
				event.cause.reasons.some(
					(reason) => Cause.isFailReason(reason) && reason.error === unavailable,
				)
			) {
				capturedWarning();
				return;
			}
			Logger.defaultLogger.log(event);
		});
		const mixed = Cause.combine(
			Cause.combine(
				Cause.fail(new Error("Release rejected")),
				Cause.die(new Error("Release defect")),
			),
			Cause.interrupt(),
		);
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
		for (const cause of [
			Cause.fail(unavailable),
			mixed,
		]) {
			const scope = Effect.runSync(Scope.make());
			const releaseResourcesFx = vi.fn(() => Effect.failCause(cause));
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
			const exit = await Effect.runPromiseExit(
				Scope.close(scope, Exit.void).pipe(Effect.provide(Logger.layer([logger]))),
			);
			expect(releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
				"bundled-lease",
				"invalid-user-lease",
			]);
			if (cause === mixed) {
				expect(Exit.isFailure(exit)).toBe(true);
				if (!Exit.isFailure(exit)) throw new Error("Release defect was hidden by cleanup");
				expect(exit.cause.reasons).toHaveLength(1);
				const defect = exit.cause.reasons[0];
				if (!Cause.isDieReason(defect)) throw new Error("Missing cleanup defect");
				if (!Cause.isCause(defect.defect))
					throw new Error("Missing complete release Cause");
				expect(defect.defect.reasons).toMatchObject(
					cause.reasons.map(({ annotations: _, ...reason }) => reason),
				);
			} else expect(Exit.isSuccess(exit)).toBe(true);
		}
		expect(capturedWarning).toHaveBeenCalledOnce();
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
});
