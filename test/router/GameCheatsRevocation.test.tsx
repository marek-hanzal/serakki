// @vitest-environment jsdom
import { RegistryContext } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { applyCheatAvailabilityFx } from "~/application-settings/fx/applyCheatAvailabilityFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { adoptTestGameEngineResourceFx } from "~test/support/createTestRendererRuntime";
import {
	createGame,
	createGameFxMock,
	createHarness,
	packageId,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "./GameLoadRouteLifecycle.test/fixture";

// These resources do not own Cheats navigation; keep native routes and the complete controller live.
vi.mock("~/game-shell/ui/PlayableGameResources", () => ({
	PlayableGameResources: ({ children }: PropsWithChildren) => children,
}));
vi.mock("~/launcher/ui/LauncherStartupHydrator", () => ({
	LauncherStartupHydrator: () => null,
}));
const roots: Array<ReturnType<typeof createRoot>> = [];
beforeEach(() => {
	setUpGameLoadRouteTest();
	vi.useRealTimers();
});
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	await tearDownGameLoadRouteTest();
});

it("keeps an accepted Settings departure when Cheats availability is revoked before its loader settles", async () => {
	createGameFxMock.mockReturnValue(Effect.succeed(createGame()));
	const f = createHarness(`/desktop/game/${packageId}/cheats`);
	const resource = await f.rendererRuntime.runPromise(adoptTestGameEngineResourceFx(packageId));
	f.rendererRuntime.runSync(applyCheatAvailabilityFx(true));
	await f.router.load();
	const scene = f.router.routesById["/desktop/game/$packageId/_scene"];
	const previousScene = scene.options.component;
	scene.options.component = () => null;
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	await act(async () =>
		root.render(
			<RegistryContext value={f.rendererRuntime.runSync(AtomRegistry.AtomRegistry)}>
				<RouterProvider router={f.router} />
			</RegistryContext>,
		),
	);
	expect(container.querySelector('[data-ui="CheatsPage"]')).not.toBeNull();
	const settings = f.router.routesById["/desktop/_launcher/settings/common"];
	const previous = settings.options.beforeLoad;
	const gate = Promise.withResolvers<void>();
	const waitingFn = vi.fn(() => gate.promise);
	settings.options.beforeLoad = waitingFn;
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.router.navigate({
				to: "/desktop/settings/common",
			});
		});
		await vi.waitFor(() => expect(waitingFn).toHaveBeenCalledOnce());
		expect(f.router.state.status).toBe("pending");
		const navigating = vi.spyOn(f.router, "navigate");
		await act(async () => f.rendererRuntime.runSync(applyCheatAvailabilityFx(false)));
		expect(container.querySelector('[data-ui="CheatsPage"]')).toBeNull();
		expect(navigating).not.toHaveBeenCalled();
		gate.resolve();
		await act(async () => {
			await departure;
		});
		expect(f.router.state.location.pathname).toBe("/desktop/settings/common");
		expect(
			f.rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			),
		).toBe(resource);
	} finally {
		settings.options.beforeLoad = previous;
		gate.resolve();
		await act(async () => {
			await departure;
		});
		scene.options.component = previousScene;
	}
});
