import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
// @vitest-environment jsdom

import { Deferred, Effect, Exit, Scope } from "effect";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import {
	createGame,
	createGameFxMock,
	createHarness,
	packageId,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "~test/router/GameLoadRouteLifecycle.test/fixture";

beforeEach(setUpGameLoadRouteTest);
afterEach(tearDownGameLoadRouteTest);

const installStudioApis = () => {
	const status = vi.fn(() =>
		Promise.resolve({
			type: "ready" as const,
		}),
	);
	const activateMcp = vi.fn(() =>
		Promise.resolve({
			type: "ready" as const,
			port: 32_310,
		}),
	);
	Object.assign(readTestRendererApiFn(), {
		studio: {
			status,
		},
		studioMcp: {
			activate: activateMcp,
		},
	});
	return {
		activateMcp,
		status,
	};
};

describe("Studio entry Game handoff", () => {
	it("cancels a stale Studio continuation without cancelling a newer Play acquisition", async () => {
		const creationGate = Effect.runSync(Deferred.make<void>());
		const disposalStarted = Effect.runSync(Deferred.make<void>());
		const disposalGate = Effect.runSync(Deferred.make<void>());
		const nextPackageId = "package-after-stale-studio";
		const firstGame = createGame({
			disposeWithoutSaveFx: Deferred.succeed(disposalStarted, undefined).pipe(
				Effect.andThen(Deferred.await(disposalGate)),
			),
		});
		const nextGame = createGame({
			createdPackageId: nextPackageId,
		});
		createGameFxMock
			.mockReturnValueOnce(Effect.succeed(firstGame))
			.mockReturnValueOnce(Effect.succeed(nextGame));
		const studioApis = installStudioApis();
		const { rendererRuntime, router } = createHarness(
			`/desktop/action/load-game/${packageId}`,
			undefined,
			Deferred.await(creationGate),
		);

		try {
			const initialLoad = router.load();
			await vi.waitFor(() => expect(createGameFxMock).toHaveBeenCalledOnce());
			expect(
				rendererRuntime.runSync(
					GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
				),
			).toBeNull();
			let staleStudioNavigation: ReturnType<typeof router.navigate>;
			await act(async () => {
				staleStudioNavigation = router.navigate({
					to: "/desktop/studio",
					replace: true,
				});
				await Promise.resolve();
				Effect.runSync(Deferred.succeed(creationGate, undefined));
				await vi.advanceTimersByTimeAsync(0);
			});
			await Effect.runPromise(Deferred.await(disposalStarted));

			const freshPlayNavigation = router.navigate({
				to: "/desktop/action/load-game/$packageId",
				params: {
					packageId: nextPackageId,
				},
				replace: true,
			});
			await Promise.resolve();
			Effect.runSync(Deferred.succeed(disposalGate, undefined));
			await vi.waitFor(() => expect(createGameFxMock).toHaveBeenCalledTimes(2));
			await vi.advanceTimersByTimeAsync(2_500);
			await freshPlayNavigation;
			await Promise.allSettled([
				initialLoad,
				staleStudioNavigation!,
			]);

			expect(studioApis.status).not.toHaveBeenCalled();
			expect(studioApis.activateMcp).not.toHaveBeenCalled();
			expect(router.state.location.pathname).toBe(`/desktop/game/${nextPackageId}/board`);
			expect(
				rendererRuntime.runSync(
					GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
				)?.game.directory.packageId,
			).toBe(nextPackageId);
		} finally {
			Effect.runSync(Deferred.succeed(creationGate, undefined));
			Effect.runSync(Deferred.succeed(disposalGate, undefined));
		}
	});

	it("keeps provisional Game ownership untouched during Studio preload", async () => {
		const discard = vi.fn();
		const game = createGame({
			disposeWithoutSaveFx: Effect.sync(discard),
		});
		createGameFxMock.mockReturnValue(Effect.succeed(game));
		const studioApis = installStudioApis();
		const { rendererRuntime, router } = createHarness("/desktop/main-menu");
		const scope = Effect.runSync(Scope.make());

		try {
			const leasePromise = rendererRuntime.runPromise(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) =>
						service.acquireLeaseFx({
							packageId,
						}),
					),
					Effect.provideService(Scope.Scope, scope),
				),
			);
			await vi.waitFor(() => expect(createGameFxMock).toHaveBeenCalledOnce());
			const lease = await leasePromise;

			await router.preloadRoute({
				to: "/desktop/studio",
			});

			expect(discard).not.toHaveBeenCalled();
			expect(studioApis.status).not.toHaveBeenCalled();
			expect(studioApis.activateMcp).not.toHaveBeenCalled();
			await expect(
				rendererRuntime.runPromise(
					GameEngineResourceFx.pipe(
						Effect.flatMap((service) => service.adoptLeaseFx(lease)),
					),
				),
			).resolves.toBe(lease.resource);
		} finally {
			await Effect.runPromise(Scope.close(scope, Exit.void));
		}
	});
});
