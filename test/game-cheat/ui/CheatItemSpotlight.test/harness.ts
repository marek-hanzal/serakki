import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";

import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import type { GameSession } from "~/game-session/type/GameSession";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { CheatItemSpotlight } from "~/game-cheat/ui/CheatItemSpotlight";
import { CheatItemSpawnProvider } from "~/game-cheat/ui/CheatItemSpawnProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const state = vi.hoisted(() => {
	let complete: (() => void) | undefined;
	let mode: "pending" | "success" = "success";
	return {
		get complete() {
			return complete;
		},
		set complete(next: (() => void) | undefined) {
			complete = next;
		},
		get mode() {
			return mode;
		},
		set mode(next: "pending" | "success") {
			mode = next;
		},
		interrupted: vi.fn(),
		spawn: vi.fn(),
	};
});

export const spotlightState = state;

vi.mock("~/game-cheat/ui/useGameCheats", () => ({
	useGameCheats: () => ({
		enabled: true,
		everEnabled: true,
		speedUpGameplay: false,
	}),
}));
vi.mock("~/game-cheat/fx/spawnCheatItemFx", async () => {
	const { Effect } = await import("effect");
	return {
		spawnCheatItemFx: ({ itemUid }: { readonly itemUid: string }) =>
			Effect.suspend(() => {
				state.spawn(itemUid);
				if (state.mode === "success") return Effect.void;
				return Effect.callback<void>((resume) => {
					state.complete = () => {
						state.complete = undefined;
						state.mode = "success";
						resume(Effect.void);
					};
					return Effect.sync(state.interrupted);
				});
			}),
	};
});
vi.mock("~/game-cheat/fx/readCheatItemCatalogFx", async () => {
	const { Effect } = await import("effect");
	return {
		readCheatItemCatalogFx: () =>
			Effect.succeed([
				{
					itemUid: "item:alpha",
					sourceResourceUids: [
						"alpha",
					],
					title: "Alpha",
				},
				{
					itemUid: "item:beta",
					sourceResourceUids: [
						"beta",
						"beta-overlay",
					],
					title: "Beta",
				},
			]),
	};
});
vi.mock("~/game-menu/ui/GameMenuProvider", () => ({
	useGameMenuControl: () => ({
		phase: "closed",
	}),
}));
vi.mock("~/item-detail-frame/ui/useItemDetailControl", () => ({
	useItemDetailControl: () => ({
		state: {
			phase: "closed",
		},
	}),
}));

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
let registry: AtomRegistry.AtomRegistry;

const sessions: GameSession[] = [];

export const createGame = async (): Promise<PlayableGame> => {
	const config = createJobTestConfig();
	const session = await createTestGameSession({
		config: prepareGameConfigFn(config),
		tickIntervalMs: 60_000,
	});
	sessions.push(session);
	return {
		...session,
		config: prepareGameConfigFn(config),
		resources: [],
		getResourceUrlFn: (resourceUid: string) => `blob:${resourceUid}`,
	};
};

export const beforeEachSpotlightTest = () => {
	registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	registry.set(CheatAvailabilityAtom, true);
	state.complete = undefined;
	state.interrupted.mockReset();
	state.mode = "success";
	state.spawn.mockReset();
};

export const afterEachSpotlightTest = async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const current of registries.splice(0)) current.dispose();
	for (const session of sessions.splice(0)) await Effect.runPromise(session.disposeWithoutSaveFx);
	document.body.replaceChildren();
};

export const setCheatAvailability = (available: boolean) => {
	registry.set(CheatAvailabilityAtom, available);
};

export interface RenderSpotlightProps {
	readonly alwaysAvailable?: boolean;
	readonly game?: PlayableGame;
	readonly onBeforeOpenFn?: () => void;
}

export const renderSpotlight = async ({
	alwaysAvailable,
	game,
	onBeforeOpenFn,
}: RenderSpotlightProps = {}) => {
	const mountedGame = game ?? (await createGame());
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const render = async (showSpotlight = true) => {
		await act(async () => {
			root.render(
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(
						CheatItemSpawnProvider,
						{
							game: mountedGame,
						},
						showSpotlight
							? createElement(CheatItemSpotlight, {
									alwaysAvailable,
									game: mountedGame,
									onBeforeOpenFn,
								})
							: null,
					),
				),
			);
		});
	};
	await render();
	return {
		container,
		game: mountedGame,
		render,
	};
};

export const toggleSpotlight = async () => {
	await act(async () => {
		document.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "p",
				code: "KeyP",
				ctrlKey: true,
				bubbles: true,
				cancelable: true,
			}),
		);
		await Promise.resolve();
	});
};

export const readSearchInput = (container: HTMLElement) => {
	const input = container.querySelector<HTMLInputElement>('input[type="search"]');
	if (input === null) throw new Error("Expected Spotlight search input.");
	return input;
};

export const changeSearchQuery = async (input: HTMLInputElement, query: string) => {
	const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
	if (setter === undefined) throw new Error("Expected native input setter.");
	await act(async () => {
		setter.call(input, query);
		input.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
};
