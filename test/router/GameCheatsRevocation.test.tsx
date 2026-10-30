import { startFx } from "~/game-start/fx/startFx";
import { GameMenuCheats } from "~/game-menu/ui/GameMenuCheats";
// @vitest-environment jsdom
import { RegistryContext } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, type PropsWithChildren, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { Outlet, RouterProvider } from "@tanstack/react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { applyCheatAvailabilityFx } from "~/application-settings/fx/applyCheatAvailabilityFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { adoptTestGameEngineResourceFx } from "~test/support/createTestRendererRuntime";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { setCheatEnabledFx } from "~/game-cheat/fx/setCheatEnabledFx";
import {
	createGame,
	createGameFxMock,
	createHarness,
	packageId,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "./GameLoadRouteLifecycle.test/fixture";

// Keep the native package route and real card/controller; renderer resources are unrelated here.
vi.mock("~/game-shell/ui/PlayableGameResources", () => ({
	PlayableGameResources: ({ children }: PropsWithChildren) => children,
}));
vi.mock("~/launcher/ui/LauncherStartupHydrator", () => ({
	LauncherStartupHydrator: () => null,
}));
let latestModel:
	| ComponentProps<typeof import("~/game-cheat/ui/Cheats").Cheats>["model"]
	| undefined;
const readModelFn = () => {
	if (!latestModel) throw new Error("Expected the mounted Cheats model.");
	return latestModel;
};
vi.mock("~/game-cheat/ui/Cheats", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/game-cheat/ui/Cheats")>();
	return {
		Cheats: (props: ComponentProps<typeof original.Cheats>) => {
			latestModel = props.model;
			return <original.Cheats {...props} />;
		},
	};
});
const roots: Array<ReturnType<typeof createRoot>> = [];
const restoreRoutes: Array<() => void> = [];
beforeEach(() => {
	setUpGameLoadRouteTest();
	vi.useRealTimers();
});
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const restoreFn of restoreRoutes.splice(0)) restoreFn();
	await tearDownGameLoadRouteTest();
});

const mountCheatsFn = async (game = createGame()) => {
	latestModel = undefined;
	createGameFxMock.mockReturnValue(Effect.succeed(game));
	const f = createHarness(`/desktop/game/${packageId}/board`);
	const resource = await f.rendererRuntime.runPromise(adoptTestGameEngineResourceFx(packageId));
	f.rendererRuntime.runSync(applyCheatAvailabilityFx(true));
	const scene = f.router.routesById["/desktop/game/$packageId/_scene"];
	const board = f.router.routesById["/desktop/game/$packageId/_scene/board"];
	const previousScene = scene.options.component,
		previousBoard = board.options.component;
	const closeFn = vi.fn(() => true);
	scene.update({
		component: Outlet,
	});
	board.update({
		component: () => (
			<GameMenuCheats
				game={resource.game}
				onCloseFn={closeFn}
			/>
		),
	});
	restoreRoutes.push(() => {
		scene.update({
			component: previousScene,
		});
		board.update({
			component: previousBoard,
		});
	});
	await f.router.load();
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
	expect(container.querySelector('[data-ui="GameMenuCheats"]')).not.toBeNull();
	return {
		...f,
		resource,
		container,
		model: readModelFn(),
		closeFn,
	};
};

it("keeps an accepted Settings departure when Cheats availability is revoked before its loader settles", async () => {
	const f = await mountCheatsFn();
	const { container, resource } = f;
	const settings = f.router.routesById["/desktop/_launcher/settings/game"];
	const previous = settings.options.beforeLoad;
	const gate = Promise.withResolvers<void>();
	const waitingFn = vi.fn(() => gate.promise);
	settings.options.beforeLoad = waitingFn;
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.router.navigate({
				to: "/desktop/settings/game",
			});
		});
		await vi.waitFor(() => expect(waitingFn).toHaveBeenCalledOnce());
		expect(f.router.state.status).toBe("pending");
		const navigating = vi.spyOn(f.router, "navigate");
		await act(async () => f.rendererRuntime.runSync(applyCheatAvailabilityFx(false)));
		expect(container.querySelector('[data-ui="GameMenuCheats"]')).not.toBeNull();
		expect(f.closeFn).not.toHaveBeenCalled();
		expect(navigating).not.toHaveBeenCalled();
		gate.resolve();
		await act(async () => {
			await departure;
		});
		expect(f.router.state.location.pathname).toBe("/desktop/settings/game");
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
	}
});

it.each([
	{
		action: "Cheat mode",
		selector: '[data-ui="CheatsEnabledForGame"] input',
		enabled: false,
	},
	{
		action: "Speed up",
		selector: '[data-ui="CheatsSpeedUpGameplay"] input',
		enabled: true,
	},
])(
	"refuses new $action writes during an accepted departure, including retained callbacks",
	async (scenario) => {
		const base = createGame();
		const session = await createTestGameSession({
			config: base.config,
			startPaused: true,
		});
		await session.runFn(startFx());
		if (scenario.enabled)
			await Effect.runPromise(
				session.runFx(
					setCheatEnabledFx({
						enabled: true,
					}),
				),
			);
		const game = {
			...base,
			...session,
		};
		const admittedFn = vi.spyOn(game, "runFx");
		const f = await mountCheatsFn(game);
		const retainedFn = scenario.enabled ? f.model.setSpeedUpGameplayFn : f.model.setEnabledFn;
		const before = game.getSnapshotFn().cheats;
		const settings = f.router.routesById["/desktop/_launcher/settings/game"];
		const previous = settings.options.beforeLoad;
		const gate = Promise.withResolvers<void>();
		const waitingFn = vi.fn(() => gate.promise);
		settings.options.beforeLoad = waitingFn;
		let departure: Promise<void> | undefined;
		try {
			await act(async () => {
				departure = f.router.navigate({
					to: "/desktop/settings/game",
				});
			});
			await vi.waitFor(() => expect(waitingFn).toHaveBeenCalledOnce());
			const input = f.container.querySelector<HTMLInputElement>(scenario.selector);
			if (!input)
				throw new Error("Expected retained Cheats control during pending departure.");
			expect(input.disabled).toBe(true);
			await act(async () => {
				input.click();
				retainedFn(true);
			});
			expect(admittedFn).not.toHaveBeenCalled();
			expect(game.getSnapshotFn().cheats).toBe(before);
		} finally {
			settings.options.beforeLoad = previous;
			gate.resolve();
			await act(async () => {
				await departure;
			});
		}
		expect(f.router.state.location.pathname).toBe("/desktop/settings/game");
	},
);
