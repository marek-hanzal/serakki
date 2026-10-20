// @vitest-environment jsdom
import type { RootRouteOptions } from "@tanstack/react-router";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { createMemoryHistory, Outlet, RouterProvider } from "@tanstack/react-router";
import { Deferred, Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { PackageGameEngineProvider } from "~/game-presentation/ui/PackageGameEngineProvider";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import type { Game } from "~/installed-game/type/Game";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { HostedGameCheats } from "../../../src/cloud-game/ui/HostedGameCheats";
import { getRouter } from "../../../src/router";

vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {},
}));
vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "",
}));
vi.mock("~/site-playground/fn/readWebsiteResourceUrlFn", () => ({
	readWebsiteResourceUrlFn: () => "",
}));
vi.mock("~/site-shell/ui/SiteShell", () => ({
	SiteShell: () => null,
}));
vi.mock("~/site-home/ui/Home", () => ({
	Home: () => null,
}));
vi.mock("~/registration/ui/Registration", () => ({
	Registration: () => null,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const createHarnessFn = async (available: boolean, settlementFx = Effect.void) => {
	const packageId = "exact.game";
	const config = prepareGameConfigFn({
		meta: {
			id: "game:cheats",
			title: "Cheats",
			runtime: "mini",
			board: {
				width: 1,
				height: 1,
			},
		},
		resources: {
			hero: "hero",
		},
		start: {
			currentSpace: 0,
			spaces: [],
		},
		items: {},
	});
	const session = await Effect.runPromise(
		createGameSessionFx({
			config,
			startPaused: true,
		}),
	);
	let admittedCommands = 0;
	const game = {
		diagnosticSessionId: crypto.randomUUID(),
		...session,
		config,
		resources: [],
		getResourceUrlFn: () => "blob:test",
		manualSaveFx: Effect.void,
		listSavesFx: Effect.succeed([]),
		prepareRestoreFx: () => Effect.succeed(Effect.void),
		directory: {
			packageId,
			contentHash: "content:cheats",
			title: "Cheats",
			runtime: "mini",
			version: "1.0",
			serakki: "1.0",
			projectRevision: 1,
			source: "user",
		},
		saveKey: {
			packageId,
		},
		runFx: (operationFx) =>
			Effect.sync(() => {
				admittedCommands += 1;
			}).pipe(
				Effect.andThen(session.runFx(operationFx)),
				Effect.tap(() => settlementFx),
			),
	} satisfies Game;
	const resource = Effect.runSync(createGameEngineResourceFx(game));
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registry.set(CheatAvailabilityAtom, available);
	const router = getRouter();
	router.routesById["/my"].options.beforeLoad = undefined;
	router.routesById["/my"].update({
		component: Outlet,
	});
	router.routesById["/my/game/$packageId"].options.beforeLoad = undefined;
	const rootOptions = {
		component: () => (
			<RegistryContext.Provider value={registry}>
				<Outlet />
			</RegistryContext.Provider>
		),
		shellComponent: ({ children }) => children,
	} satisfies RootRouteOptions;
	router.routeTree.update(rootOptions);
	router.routesById["/my/game/$packageId"].update({
		component: () => (
			<PackageGameEngineProvider game={resource.game}>
				<Outlet />
			</PackageGameEngineProvider>
		),
	});
	router.routesById["/my/game/$packageId/cheats"].update({
		component: HostedGameCheats,
	});
	router.routesById["/my/game/$packageId/board"].update({
		component: () => <div data-ui="Board" />,
	});
	const initialLocation = router.buildLocation({
		to: "/my/game/$packageId/cheats",
		params: {
			packageId,
		},
		search: {},
	});
	router.update({
		context: router.options.context,
		history: createMemoryHistory({
			initialEntries: [
				initialLocation.href,
			],
		}),
	});
	const container = document.createElement("div");
	const root = createRoot(container);
	await act(async () => {
		await router.load();
		root.render(<RouterProvider router={router} />);
	});
	return {
		container,
		router,
		session,
		readAdmittedCommandsFn: () => admittedCommands,
		setAvailableFn: (value: boolean) => registry.set(CheatAvailabilityAtom, value),
		disposeFn: async () => {
			await act(async () => root.unmount());
			registry.dispose();
			await Effect.runPromise(session.disposeWithoutSaveFx);
		},
	};
};

it("rejects cold hosted Cheats entry without exposing controls or marking the save", async () => {
	const harness = await createHarnessFn(false);
	try {
		expect(harness.container.querySelector('[data-ui="Cheats"]')).toBeNull();
		await act(async () => {
			await vi.waitFor(() =>
				expect(harness.router.state.matches.at(-1)?.routeId).toBe(
					"/my/game/$packageId/board",
				),
			);
		});
		expect(
			harness.router.state.matches.find((match) => match.routeId === "/my/game/$packageId")
				?.params.packageId,
		).toBe("exact.game");
		expect(harness.router.history.canGoBack()).toBe(false);
		expect(harness.container.querySelector('[data-ui="Board"]')).not.toBeNull();
		expect(harness.readAdmittedCommandsFn()).toBe(0);
		expect(harness.session.getSnapshotFn().cheats.everEnabled).toBe(false);
	} finally {
		await harness.disposeFn();
	}
});

it("retires hosted Cheat controls immediately and waits for the accepted command before replacing Board", async () => {
	const release = Deferred.makeUnsafe<void>();
	let interrupted = false;
	const harness = await createHarnessFn(
		true,
		Deferred.await(release).pipe(
			Effect.onInterrupt(() =>
				Effect.sync(() => {
					interrupted = true;
				}),
			),
		),
	);
	try {
		const enable = harness.container.querySelector<HTMLInputElement>(
			'[data-ui="CheatsEnabledForGame"] input',
		);
		if (enable === null) throw new Error("Expected admitted Cheat controls.");
		await act(async () => enable.click());
		expect(harness.readAdmittedCommandsFn()).toBe(1);
		expect(harness.session.getSnapshotFn().cheats.everEnabled).toBe(true);
		await act(async () => harness.setAvailableFn(false));
		expect(harness.container.querySelector('[data-ui="Cheats"]')).toBeNull();
		expect(harness.router.state.matches.at(-1)?.routeId).toBe("/my/game/$packageId/cheats");
		expect(interrupted).toBe(false);
		await act(async () => {
			await Effect.runPromise(Deferred.succeed(release, undefined));
		});
		await act(async () => {
			await vi.waitFor(() =>
				expect(harness.router.state.matches.at(-1)?.routeId).toBe(
					"/my/game/$packageId/board",
				),
			);
		});
		expect(harness.router.history.canGoBack()).toBe(false);
		expect(harness.container.querySelector('[data-ui="Board"]')).not.toBeNull();
		expect(harness.readAdmittedCommandsFn()).toBe(1);
		expect(interrupted).toBe(false);
	} finally {
		await Effect.runPromise(Deferred.succeed(release, undefined));
		await harness.disposeFn();
	}
});
