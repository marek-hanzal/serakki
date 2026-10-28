// @vitest-environment jsdom

import { RegistryContext } from "@effect/atom-react";
import { createMemoryHistory, Outlet } from "@tanstack/react-router";
import { Deferred, Effect } from "effect";
import { act, type PropsWithChildren, type ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import {
	createGame,
	createGameFxMock,
	createHarness,
	packageId,
	renderRouter,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "~test/router/GameLoadRouteLifecycle.test/fixture";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { adoptTestGameEngineResourceFx } from "~test/support/createTestRendererRuntime";

vi.mock("~/game-shell/ui/PlayableGameResources", () => ({
	PlayableGameResources: ({ children }: PropsWithChildren) => children,
}));
vi.mock("~/game-shell/ui/GameShell", () => ({
	GameShell: ({
		children,
		menu,
	}: PropsWithChildren<{
		menu: ReactNode;
	}>) => (
		<RegistryContext.Provider value={RendererAtomRegistry}>
			<GameMenuProvider>
				{children}
				{menu}
			</GameMenuProvider>
		</RegistryContext.Provider>
	),
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeEach(() => {
	setUpGameLoadRouteTest();
	vi.useRealTimers();
});
afterEach(tearDownGameLoadRouteTest);

it("keeps Browser Back when a retained Board's earlier quick-load lookup completes", async () => {
	const listStarted = Deferred.makeUnsafe<void>();
	const listGate = Deferred.makeUnsafe<void>();
	const leaveStarted = Deferred.makeUnsafe<void>();
	const leaveGate = Deferred.makeUnsafe<void>();
	const raw = createGame();
	const session = await createTestGameSession({
		config: raw.config,
		startPaused: true,
	});
	const prepareRestoreFn = vi.fn(raw.prepareRestoreFx);
	createGameFxMock.mockReturnValue(
		Effect.succeed({
			...raw,
			...session,
			listSavesFx: Deferred.succeed(listStarted, undefined).pipe(
				Effect.andThen(Deferred.await(listGate)),
				Effect.as([
					{
						slot: "manual" as const,
						savedAt: 1_700_000_000_000,
					},
				]),
			),
			prepareRestoreFx: prepareRestoreFn,
			disposeFx: Deferred.succeed(leaveStarted, undefined).pipe(
				Effect.andThen(Deferred.await(leaveGate)),
				Effect.andThen(session.disposeFx),
			),
		}),
	);
	const { rendererRuntime, router } = createHarness(`/desktop/game/${packageId}/board`);
	const resource = await rendererRuntime.runPromise(adoptTestGameEngineResourceFx(packageId));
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
	router.routesById["/desktop"].options.component = Outlet;
	router.routesById["/desktop/game/$packageId/_scene/board"].options.component = () => (
		<div data-ui="TestBoard" />
	);
	await router.load();
	const container = await renderRouter(router);
	try {
		await act(async () => {
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "F9",
					cancelable: true,
				}),
			);
		});
		await Effect.runPromise(Deferred.await(listStarted));
		await act(async () => router.history.back());
		await Effect.runPromise(Deferred.await(leaveStarted));
		expect(resource.game.presentation.isRetiredFn()).toBe(true);
		expect(container.querySelector('[data-ui="TestBoard"]')).not.toBeNull();
		const acceptedBack = router.state.location.href;
		expect(acceptedBack).toContain("/action/leave?destination=main-menu");
		await act(async () => Effect.runSync(Deferred.succeed(listGate, undefined)));
		expect(router.state.location.href).toBe(acceptedBack);
		expect(prepareRestoreFn).not.toHaveBeenCalled();
		await act(async () => Effect.runSync(Deferred.succeed(leaveGate, undefined)));
		await vi.waitFor(() => expect(router.state.location.pathname).toBe("/desktop/main-menu"));
	} finally {
		Effect.runSync(Deferred.succeed(listGate, undefined));
		Effect.runSync(Deferred.succeed(leaveGate, undefined));
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
});
