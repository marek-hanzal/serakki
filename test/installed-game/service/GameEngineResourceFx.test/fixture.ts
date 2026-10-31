import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { Effect, Exit, Fiber, ManagedRuntime, Scope } from "effect";
import { afterEach } from "vitest";
import { type Game } from "~/installed-game/type/Game";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { GameEngineResourceLayer } from "~/installed-game/layer/GameEngineResourceLayer";
import { type createGameEngineResourceServiceFx } from "~/installed-game/fx/createGameEngineResourceServiceFx";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { type GameEngineLease } from "~/installed-game/service/GameEngineLease";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { makeTestGameTransitionFieldsFx } from "~test/support/makeTestGameTransitionFieldsFx";
import { testGameRead } from "~test/support/testGameRead";
export const runtimes: Array<ManagedRuntime.ManagedRuntime<GameEngineResourceFx, never>> = [];

export const makeResource = ({
	disposeFx = Effect.void,
	disposeWithoutSaveFx = Effect.void,
	prepareRestoreFx = () => Effect.succeed(Effect.void),
	packageId,
}: {
	readonly disposeFx?: Game["disposeFx"];
	readonly disposeWithoutSaveFx?: Game["disposeWithoutSaveFx"];
	readonly prepareRestoreFx?: Game["prepareRestoreFx"];
	readonly packageId: string;
}) =>
	Effect.runSync(
		createGameEngineResourceFx<Game>({
			diagnosticSessionId: crypto.randomUUID(),
			directory: {
				packageId,
				contentHash: `content:${packageId}`,
				title: testGameDirectoryConfig.meta.title,
				version: "1.0",
				serakki: SerakkiAppVersion,
				projectRevision: 1,
				source: "user",
			},
			config: prepareGameConfigFn(testGameDirectoryConfig),
			disposeFx,
			disposeWithoutSaveFx,
			flushSaveFx: Effect.void,
			manualSaveFx: Effect.void,
			listSavesFx: Effect.succeed([]),
			prepareRestoreFx,
			resources: [],
			getResourceUrlFn: () => "blob:test",
			...Effect.runSync(
				makeTestGameTransitionFieldsFx(
					RuntimeSchema.parse({
						cheats: {
							enabled: false,
							everEnabled: false,
							speedUpGameplay: false,
						},
						time: 720,
						currentSpace: readSpaceInstanceIdFn({
							spaceUid: "initial",
						}),
						spaceUidByInstance: {
							[readSpaceInstanceIdFn({
								spaceUid: "initial",
							})]: "initial",
						},
						items: [],
						jobs: [],
						jobQueue: [],
						defaultProductionByOwnerItemId: {},
					}),
				),
			),
			readFn: testGameRead,
			runFn: () => Promise.reject(new Error("Not used by this test.")),
			saveKey: {
				packageId,
			},
			subscribeFn: () => () => undefined,
			subscribeEventsFn: () => () => undefined,
		}),
	);

export const createHarness = (
	createResourceFx: createGameEngineResourceServiceFx.Dependencies["createResourceFx"],
	clearSaveFx: Parameters<typeof GameEngineResourceLayer>[0]["clearSaveFx"] = () => Effect.void,
) => {
	const runtime = ManagedRuntime.make(
		GameEngineResourceLayer({
			clearSaveFx,
			createResourceFx,
		}),
	);
	runtimes.push(runtime);

	const acquireLeaseEffect = (packageId: string, scope: Scope.Closeable) =>
		GameEngineResourceFx.pipe(
			Effect.flatMap((service) =>
				service.acquireLeaseFx({
					packageId,
				}),
			),
			Effect.provideService(Scope.Scope, scope),
		);

	const startLease = (packageId: string) => {
		const scope = Effect.runSync(Scope.make());
		return {
			close: () => Effect.runPromise(Scope.close(scope, Exit.void)),
			promise: runtime.runPromise(acquireLeaseEffect(packageId, scope)),
		};
	};

	const recoverFailedSaveEffect = (packageId: string) =>
		GameEngineResourceFx.pipe(
			Effect.flatMap((service) =>
				service.recoverFailedSaveFx({
					packageId,
				}),
			),
		);
	const claimForCloseEffect = GameEngineResourceFx.pipe(
		Effect.flatMap((service) => service.claimForCloseFx),
	);

	return {
		retire: () =>
			runtime.runPromise(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.retireFx)),
			),
		prepareStudioHandoff: () =>
			runtime.runPromise(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) => service.prepareStudioHandoffFx),
				),
			),
		claimForClose: () => runtime.runPromise(claimForCloseEffect),
		close: (resource: InstalledGameEngineResource) =>
			runtime.runPromise(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.closeFx(resource))),
			),
		adopt: (lease: GameEngineLease) =>
			runtime.runPromise(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.adoptLeaseFx(lease))),
			),
		current: () =>
			runtime.runPromise(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			),
		discardFailed: (packageId: string) =>
			runtime.runPromise(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) => service.discardFailedFx(packageId)),
				),
			),
		recoverFailedSave: (packageId: string) =>
			runtime.runPromise(recoverFailedSaveEffect(packageId)),
		release: (resource: InstalledGameEngineResource) =>
			runtime.runPromise(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) =>
						service.releaseFx({
							resource,
						}),
					),
				),
			),
		releaseAlreadyFinalized: (resource: InstalledGameEngineResource) =>
			runtime.runPromise(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) =>
						service.releaseFx({
							allowAlreadyFinalized: true,
							resource,
						}),
					),
				),
			),
		reset: (resource: InstalledGameEngineResource) =>
			runtime.runPromise(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) =>
						service.resetFx({
							resource,
						}),
					),
				),
			),
		runtime,
		startRecovery: (packageId: string) => {
			const fiber = runtime.runFork(recoverFailedSaveEffect(packageId));
			return {
				interrupt: () => Effect.runPromise(Fiber.interrupt(fiber)),
				promise: Effect.runPromise(Fiber.join(fiber)),
			};
		},
		startCloseClaim: () => {
			const fiber = runtime.runFork(claimForCloseEffect);
			return {
				exit: Effect.runPromise(Fiber.await(fiber)),
				interrupt: () => Effect.runPromise(Fiber.interrupt(fiber)),
			};
		},
		startLease,
		startLeaseExit: (packageId: string) => {
			const scope = Effect.runSync(Scope.make());
			return {
				close: () => Effect.runPromise(Scope.close(scope, Exit.void)),
				promise: runtime.runPromiseExit(acquireLeaseEffect(packageId, scope)),
			};
		},
	};
};

afterEach(async () => {
	for (const runtime of runtimes.splice(0)) {
		await runtime.dispose();
	}
});
