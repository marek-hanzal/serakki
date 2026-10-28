// @vitest-environment jsdom

import { createMemoryHistory, Outlet } from "@tanstack/react-router";
import { Deferred, Effect } from "effect";
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import type { useGameEntryController } from "~/game-onboarding/ui/useGameEntryController";
import { createTestGameSession } from "~test/support/createTestGameSession";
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
vi.mock("~/game-onboarding/ui/GameEntry", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/game-onboarding/ui/GameEntry")>();
	return {
		GameEntry: (props: useGameEntryController.Props) => {
			if (entryFailure.error !== undefined) throw entryFailure.error;
			return createElement(original.GameEntry, props);
		},
	};
});
vi.mock("~/game-onboarding/ui/TutorialExample", () => ({
	TutorialExample: () => createElement("div", null, "Practice presentation"),
}));

beforeEach(() => {
	entryFailure.error = undefined;
	setUpGameLoadRouteTest();
});
afterEach(tearDownGameLoadRouteTest);

describe("game load action lifecycle", () => {
	it("repairs direct Board entry and rejects retained welcome actions after Browser Back", async () => {
		vi.useRealTimers();
		const raw = createGame();
		const session = await createTestGameSession({
			config: raw.config,
			startPaused: true,
		});
		const game = {
			...raw,
			...session,
		};
		createGameFxMock.mockReturnValue(Effect.succeed(game));
		const { rendererRuntime, router } = createHarness(`/desktop/game/${packageId}/board`);
		router.update({
			context: router.options.context,
			history: createMemoryHistory({
				initialEntries: [
					"/desktop/main-menu",
					`/desktop/game/${packageId}/board`,
				],
			}),
			defaultPendingMs: Infinity,
		});
		const menuRoute = router.routesById["/desktop/_launcher/main-menu"];
		const desktopRoute = router.routesById["/desktop"];
		const sceneRoute = router.routesById["/desktop/game/$packageId/_scene"];
		const boardRoute = router.routesById["/desktop/game/$packageId/_scene/board"];
		const original = {
			menuLoader: menuRoute.options.loader,
			menuComponent: menuRoute.options.component,
			desktopComponent: desktopRoute.options.component,
			sceneComponent: sceneRoute.options.component,
			boardComponent: boardRoute.options.component,
		};
		const backGate = Promise.withResolvers<void>();
		const loadMenuFn = vi.fn(async () => {
			await backGate.promise;
			return {
				packageId: null,
				saves: [],
			};
		});
		menuRoute.options.loader = loadMenuFn;
		menuRoute.options.component = () => createElement("div", null, "Main menu");
		desktopRoute.options.component = Outlet;
		sceneRoute.options.component = Outlet;
		boardRoute.options.component = () =>
			createElement(
				"div",
				{
					"data-ui": "TestBoard",
				},
				"Installed Board",
			);
		try {
			await router.load();
			expect(router.state.location.pathname).toBe(`/desktop/enter-game/${packageId}`);
			expect(createGameFxMock).not.toHaveBeenCalled();
			expect(
				rendererRuntime.runSync(
					GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
				),
			).toBeNull();
			const container = await renderRouter(router);
			await act(async () => router.history.back());
			await vi.waitFor(() => expect(loadMenuFn).toHaveBeenCalledOnce());
			expect(router.state.status).toBe("pending");
			expect(container.querySelector('[data-ui="GameEntry"]')).not.toBeNull();
			const navigating = vi.spyOn(router, "navigate");
			await act(async () => {
				container
					.querySelector<HTMLButtonElement>('[data-action="next tutorial screen"]')
					?.click();
				container
					.querySelector<HTMLButtonElement>('[data-action="skip tutorial"]')
					?.click();
				container
					.querySelector<HTMLButtonElement>('[data-action="return to main menu"]')
					?.click();
			});
			expect(navigating).not.toHaveBeenCalled();
			expect(router.state.location.pathname).toBe("/desktop/main-menu");
			expect(container.textContent).toContain("1 of 4");
			expect(createGameFxMock).not.toHaveBeenCalled();
			expect(clearSaveMock).not.toHaveBeenCalled();
			await act(async () => router.history.forward());
			await vi.waitFor(() => {
				expect(router.state.status).toBe("idle");
				expect(router.state.location.pathname).toBe(`/desktop/enter-game/${packageId}`);
			});
			await act(async () =>
				container
					.querySelector<HTMLButtonElement>('[data-action="next tutorial screen"]')
					?.click(),
			);
			expect(container.textContent).toContain("2 of 4");
			backGate.resolve();
			await act(async () =>
				container
					.querySelector<HTMLButtonElement>('[data-action="return to main menu"]')
					?.click(),
			);
			await vi.waitFor(() => expect(router.state.status).toBe("idle"));
			expect(router.state.location.pathname).toBe("/desktop/main-menu");
			expect(createGameFxMock).not.toHaveBeenCalled();
			await act(async () => {
				await router.navigate({
					to: "/desktop/game/$packageId/board",
					params: {
						packageId,
					},
				});
			});
			const skip = container.querySelector<HTMLButtonElement>(
				'[data-action="skip tutorial"]',
			);
			expect(skip).not.toBeNull();
			await act(async () => {
				skip?.click();
				skip?.click();
			});
			await vi.waitFor(() =>
				expect(router.state.location.pathname).toBe(`/desktop/game/${packageId}/board`),
			);

			expect(createGameFxMock).toHaveBeenCalledOnce();
			expect(router.state.location.pathname).toBe(`/desktop/game/${packageId}/board`);
			expect(
				rendererRuntime.runSync(
					GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
				)?.game.directory,
			).toBe(game.directory);
		} finally {
			backGate.resolve();
			menuRoute.options.loader = original.menuLoader;
			menuRoute.options.component = original.menuComponent;
			desktopRoute.options.component = original.desktopComponent;
			sceneRoute.options.component = original.sceneComponent;
			boardRoute.options.component = original.boardComponent;
			await Effect.runPromise(session.disposeWithoutSaveFx);
		}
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
