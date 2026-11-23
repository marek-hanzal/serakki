import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import { Cause, Effect, Exit, Fiber, Logger, Scope } from "effect";
import { describe, expect, it, vi } from "vitest";

import { loadGameDirectoryFx } from "~/game-catalog/fx/loadGameDirectoryFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { SerakkiAppVersion } from "~/release/constant/SerakkiAppVersion";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";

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

const createStorageFn = (file: GameDirectoryStorage.InstalledFile | null): GameDirectoryStorage => ({
	...UnusedGameDirectoryStorage,
	readFx: () => Effect.succeed(file),
});

describe("loadGameDirectoryFx", () => {
	it("reports an absent package as not registered", async () => {
		await expect(
			Effect.runPromise(
				Effect.scoped(
					loadGameDirectoryFx({
						packageId: "package:absent",
					}).pipe(Effect.provideService(GameDirectoryStorage, createStorageFn(null))),
				),
			),
		).rejects.toThrow("Game package:absent is not registered.");
	});

	it("rejects an invalid host config with its reason and releases its resource session", async () => {
		const packageId = "package:invalid-host-config";
		const releaseResourcesFx = vi.fn(() => Effect.void);
		const file = createFileFn(packageId, {
			resourceSessionId: "rejected-config-session",
			config: {
				...testGameDirectoryConfig,
				meta: {
					...testGameDirectoryConfig.meta,
					id: "another-package",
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
							...createStorageFn(file),
							releaseResourcesFx,
						}),
					),
				),
			),
		).rejects.toThrow("but its config declares another-package");
		expect(releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
			"rejected-config-session",
		]);
	});

	it("rejects a host answer for another package and releases its resource session", async () => {
		const releaseResourcesFx = vi.fn(() => Effect.void);
		const file = createFileFn("package:returned", {
			resourceSessionId: "mismatched-package-session",
		});
		await expect(
			Effect.runPromise(
				Effect.scoped(
					loadGameDirectoryFx({
						packageId: "package:requested",
					}).pipe(
						Effect.provideService(GameDirectoryStorage, {
							...createStorageFn(file),
							releaseResourcesFx,
						}),
					),
				),
			),
		).rejects.toThrow("requested as package package:requested, but the host returned");
		expect(releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
			"mismatched-package-session",
		]);
	});

	it("retains the lease until closure and preserves defects in release Cause", async () => {
		const packageId = "package:leased";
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
		const file = createFileFn(packageId, {
			resourceSessionId: "lease",
		});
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
						...createStorageFn(file),
						releaseResourcesFx,
					}),
					Effect.provideService(Scope.Scope, scope),
				),
			);
			expect(loaded.descriptor.packageId).toBe(packageId);
			expect(releaseResourcesFx).not.toHaveBeenCalled();
			const exit = await Effect.runPromiseExit(
				Scope.close(scope, Exit.void).pipe(Effect.provide(Logger.layer([logger]))),
			);
			expect(releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
				"lease",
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
			| ((file: GameDirectoryStorage.InstalledFile | null) => void)
			| undefined;
		const releaseResourcesFx = vi.fn(() => Effect.void);
		const fiber = Effect.runFork(
			Effect.scoped(
				loadGameDirectoryFx({
					packageId,
				}).pipe(
					Effect.provideService(GameDirectoryStorage, {
						...createStorageFn(null),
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
		completeReadFn(
			createFileFn(packageId, {
				resourceSessionId: "late-native-lease",
			}),
		);
		await interrupted;
		expect(releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
			"late-native-lease",
		]);
	});
});
