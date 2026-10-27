// @vitest-environment jsdom

import { Deferred, Effect } from "effect";
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import {
	createGame,
	createGameFxMock,
	createHarness,
	packageId,
	renderRouter,
	clickControl,
	clearSaveMock,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
	waitForEffectSettlement,
} from "~test/router/GameLoadRouteLifecycle.test/fixture";

const entryFailure = vi.hoisted(
	(): {
		error: unknown;
	} => ({
		error: undefined,
	}),
);
vi.mock("~/game-onboarding/ui/GameEntry", () => ({
	GameEntry: ({
		onEnterFn,
		onReturnFn,
	}: {
		readonly onEnterFn: () => Promise<void>;
		readonly onReturnFn: () => Promise<void>;
	}) => {
		if (entryFailure.error !== undefined) throw entryFailure.error;
		return createElement(
			"div",
			null,
			createElement(
				"button",
				{
					onClick: onEnterFn,
				},
				"Enter world",
			),
			createElement(
				"button",
				{
					onClick: onReturnFn,
				},
				"Main menu",
			),
		);
	},
}));

beforeEach(() => {
	entryFailure.error = undefined;
	setUpGameLoadRouteTest();
});
afterEach(tearDownGameLoadRouteTest);

describe("game load action lifecycle", () => {
	it("repairs a direct Board entry through onboarding before acquiring its Game", async () => {
		const game = createGame();
		createGameFxMock.mockReturnValue(Effect.succeed(game));
		const { rendererRuntime, router } = createHarness(`/desktop/game/${packageId}/board`);

		await router.load();
		expect(router.state.location.pathname).toBe(`/desktop/enter-game/${packageId}`);
		expect(createGameFxMock).not.toHaveBeenCalled();
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			),
		).toBeNull();
		const container = await renderRouter(router);
		await clickControl(container, "Main menu");
		expect(router.state.location.pathname).toBe("/desktop/main-menu");
		expect(createGameFxMock).not.toHaveBeenCalled();
		expect(clearSaveMock).not.toHaveBeenCalled();
		await act(async () => {
			await router.navigate({
				to: "/desktop/game/$packageId/board",
				params: {
					packageId,
				},
			});
		});
		await clickControl(container, "Enter world");

		expect(createGameFxMock).toHaveBeenCalledOnce();
		expect(router.state.location.pathname).toBe(`/desktop/game/${packageId}/board`);
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			)?.game.directory,
		).toBe(game.directory);
	});

	it("returns from a sessionless entry failure without acquiring or clearing a Game", async () => {
		entryFailure.error = new Error("The selected external package is unavailable.");
		const { rendererRuntime, router } = createHarness(`/desktop/enter-game/${packageId}`);
		await router.load();
		const container = await renderRouter(router);
		expect(container.querySelector('[data-ui="ActionErrorPage"]')).not.toBeNull();
		expect(container.querySelector('[data-ui="RootFatalErrorPage"]')).toBeNull();
		await clickControl(container, "Main menu");
		expect(router.state.location.pathname).toBe("/desktop/main-menu");
		expect(createGameFxMock).not.toHaveBeenCalled();
		expect(clearSaveMock).not.toHaveBeenCalled();
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			),
		).toBeNull();
	});

	it("cancels an unfinished route-owned creation when navigation leaves the load action", async () => {
		const interrupted = vi.fn();
		createGameFxMock.mockReturnValue(
			Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(interrupted))),
		);
		const { rendererRuntime, router } = createHarness(`/desktop/action/load-game/${packageId}`);
		const loading = router.load();
		await vi.waitFor(() => expect(createGameFxMock).toHaveBeenCalledOnce());

		await act(async () => {
			const navigation = router.navigate({
				to: "/desktop/main-menu",
				replace: true,
			});
			await Promise.resolve();
			await vi.advanceTimersByTimeAsync(2_500);
			await navigation;
		});
		await loading;

		expect(router.state.location.pathname).toBe("/desktop/main-menu");
		await waitForEffectSettlement(() => expect(interrupted).toHaveBeenCalledOnce());
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			),
		).toBeNull();
	});

	it("discards a late Game completion after its load route has been cancelled", async () => {
		const creationGate = Effect.runSync(Deferred.make<void>());
		const discard = vi.fn();
		createGameFxMock.mockReturnValue(
			Effect.succeed(
				createGame({
					disposeWithoutSaveFx: Effect.sync(discard),
				}),
			),
		);
		const { rendererRuntime, router } = createHarness(
			`/desktop/action/load-game/${packageId}`,
			undefined,
			Deferred.await(creationGate),
		);
		const loading = router.load();
		await vi.waitFor(() => expect(createGameFxMock).toHaveBeenCalledOnce());
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			),
		).toBeNull();

		await act(async () => {
			const navigation = router.navigate({
				to: "/desktop/main-menu",
				replace: true,
			});
			await Promise.resolve();
			Effect.runSync(Deferred.succeed(creationGate, undefined));
			await vi.advanceTimersByTimeAsync(0);
			await navigation;
		});
		await loading;

		expect(router.state.location.pathname).toBe("/desktop/main-menu");
		await waitForEffectSettlement(() => expect(discard).toHaveBeenCalledOnce());
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			),
		).toBeNull();
	});

	it("replaces a pending different-package creation without joining or poisoning either resource", async () => {
		const nextPackageId = "package-route-load-next";
		createGameFxMock.mockReturnValueOnce(Effect.never).mockReturnValueOnce(
			Effect.succeed(
				createGame({
					createdPackageId: nextPackageId,
				}),
			),
		);
		const { rendererRuntime, router } = createHarness(`/desktop/action/load-game/${packageId}`);
		const firstLoading = router.load();
		await vi.waitFor(() => expect(createGameFxMock).toHaveBeenCalledOnce());

		await act(async () => {
			const navigation = router.navigate({
				to: "/desktop/action/load-game/$packageId",
				params: {
					packageId: nextPackageId,
				},
				replace: true,
			});
			await Promise.resolve();
			await vi.waitFor(() => expect(createGameFxMock).toHaveBeenCalledTimes(2));
			await vi.advanceTimersByTimeAsync(2_500);
			await navigation;
		});
		await firstLoading;

		expect(createGameFxMock).toHaveBeenCalledTimes(2);
		expect(router.state.location.pathname).toBe(`/desktop/game/${nextPackageId}/board`);
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			)?.game.directory.packageId,
		).toBe(nextPackageId);
	});
});
