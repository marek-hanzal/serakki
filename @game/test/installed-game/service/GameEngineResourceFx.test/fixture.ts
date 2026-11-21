import { createInstalledGameFixture } from "~test/installed-game/support/createInstalledGameFixture";
import { Effect, Fiber, Layer, ManagedRuntime } from "effect";
import { afterEach } from "vitest";
import { type Game } from "~/installed-game/type/Game";
import { SerakkiAppVersion } from "~/release/constant/SerakkiAppVersion";
import { createGameEngineResourceServiceFx } from "~/installed-game/fx/createGameEngineResourceServiceFx";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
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
		createGameEngineResourceFx<Game>(
			createInstalledGameFixture({
				directory: {
					packageId,
					contentHash: `content:${packageId}`,
					title: testGameDirectoryConfig.meta.title,
					version: "1.0",
					serakki: SerakkiAppVersion,
					source: "user",
				},
				disposeFx,
				disposeWithoutSaveFx,
				prepareRestoreFx,
				saveKey: {
					packageId,
				},
			}).game,
		),
	);

export const createHarness = (
	createResourceFx: createGameEngineResourceServiceFx.Dependencies["createResourceFx"],
	clearSaveFx: createGameEngineResourceServiceFx.Dependencies["clearSaveFx"] = () => Effect.void,
) => {
	const runtime = ManagedRuntime.make(
		Layer.effect(
			GameEngineResourceFx,
			createGameEngineResourceServiceFx({
				clearSaveFx,
				createResourceFx,
			}),
		),
	);
	runtimes.push(runtime);
	const service = runtime.runSync(GameEngineResourceFx);
	const current = () => runtime.runSync(service.currentFx);
	return {
		runtime,
		service,
		current,
		/** Reads the sticky bootstrap receipt the routes pass back to the owner. */
		failure: () => {
			const state = current();
			if (state._tag !== "Failed") throw new Error(`Expected Failed, got ${state._tag}.`);
			return state.failure;
		},
		open: (packageId: string, fresh?: boolean) =>
			runtime.runPromise(
				service.openFx({
					packageId,
					fresh,
				}),
			),
		openExit: (packageId: string) =>
			runtime.runPromiseExit(
				service.openFx({
					packageId,
				}),
			),
		release: (resource: InstalledGameEngineResource) =>
			runtime.runPromise(service.releaseFx(resource)),
		reset: (resource: InstalledGameEngineResource) =>
			runtime.runPromise(service.resetFx(resource)),
		close: () => runtime.runPromise(service.closeFx),
		retire: () => runtime.runPromise(service.retireFx),
		discardFailed: (failure: GameEngineResourceFx.BootstrapFailure) =>
			runtime.runPromise(service.discardFailedFx(failure)),
		recoverFailedSave: (failure: GameEngineResourceFx.BootstrapFailure) =>
			runtime.runPromise(service.recoverFailedSaveFx(failure)),
		startRecovery: (failure: GameEngineResourceFx.BootstrapFailure) => {
			const fiber = runtime.runFork(service.recoverFailedSaveFx(failure));
			return {
				interrupt: () => Effect.runPromise(Fiber.interrupt(fiber)),
				promise: Effect.runPromise(Fiber.join(fiber)),
			};
		},
	};
};

afterEach(async () => {
	for (const runtime of runtimes.splice(0)) {
		await runtime.dispose();
	}
});
