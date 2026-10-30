import { startFx } from "~/game-start/fx/startFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";
import { GameLanguageContext } from "~/game-language/ui/GameLanguageContext";
import { GamePackTranslationProvider } from "~/game-presentation/ui/GamePackTranslationProvider";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, vi } from "vitest";

import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { setCheatEnabledFx } from "~/game-cheat/fx/setCheatEnabledFx";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { ItemDetailProvider } from "~/item-detail-frame/ui/ItemDetailProvider";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import type { GameSession } from "~/game-session/type/GameSession";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { CheatItemSpotlight } from "~/game-cheat/ui/CheatItemSpotlight";
import { CheatItemSpawnCommandAtom } from "~/game-cheat/atom/CheatItemSpawnCommandAtom";
import { CheatItemSpawnProvider } from "~/game-cheat/ui/CheatItemSpawnProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const state = vi.hoisted(() => {
	let complete: (() => void) | undefined;
	let mode: "pending" | "success" = "success";
	let failure: unknown;
	return {
		get failure() {
			return failure;
		},
		set failure(next: unknown) {
			failure = next;
		},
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

vi.mock("~/game-cheat/fx/spawnCheatItemFx", async () => {
	const { Effect } = await import("effect");
	return {
		spawnCheatItemFx: ({ itemUid }: { readonly itemUid: string }) =>
			Effect.suspend(() => {
				state.spawn(itemUid);
				if (state.failure !== undefined) return Effect.fail(state.failure);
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
const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
let registry: AtomRegistry.AtomRegistry;

const sessions: GameSession[] = [];

export const createGame = async (): Promise<GameEngine> => {
	const base = createJobTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			"item:alpha": {
				...base.items.water,
				uid: "item:alpha",
				title: "Alpha",
				lines: [],
			},
			"item:beta": {
				...base.items.water,
				uid: "item:beta",
				title: "Beta",
				lines: [],
			},
		},
		translations: {
			cs: [
				{
					target: {
						type: "item",
						itemUid: "item:beta",
						field: "title",
					},
					value: "Beta",
					translation: "Hruška",
				},
			],
			"zh-Hans": [
				{
					target: {
						type: "item",
						itemUid: "item:beta",
						field: "title",
					},
					value: "Beta",
					translation: "梨",
				},
			],
		},
	});
	const session = await createTestGameSession({
		config: prepareGameConfigFn(config),
		tickIntervalMs: 60_000,
	});
	await session.runFn(startFx());
	sessions.push(session);
	await Effect.runPromise(
		session.runFx(
			setCheatEnabledFx({
				enabled: true,
			}),
		),
	);
	return Effect.runSync(
		createGameEngineResourceFx({
			...session,
			config: prepareGameConfigFn(config),
			resources: [],
			getResourceUrlFn: (resourceUid: string) => `blob:${resourceUid}`,
		}),
	).game;
};

afterAll(() => RendererRuntime.dispose());

export const beforeEachSpotlightTest = () => {
	if (!RendererRuntime.isInstalledFn())
		Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	registry.set(CheatAvailabilityAtom, true);
	state.complete = undefined;
	state.failure = undefined;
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
	readonly game?: GameEngine;
	readonly language?: GameLanguageSchema.Type;
	readonly onBeforeOpenFn?: () => void;
}

export const renderSpotlight = async ({
	alwaysAvailable,
	game,
	language = "en",
	onBeforeOpenFn,
}: RenderSpotlightProps = {}) => {
	let mountedGame = game ?? (await createGame());
	let mountedLanguage = language;
	let menu: GameMenuControl | undefined;
	let detail: ItemDetailControl | undefined;
	const DetailProbe = () => {
		detail = useItemDetailControl();
		return null;
	};
	const Boundary = ({
		children,
		game,
	}: PropsWithChildren<{
		readonly game: GameEngine;
	}>) => {
		menu = useGameMenuControl();
		return createElement(
			ItemDetailProvider,
			{
				game,
				gameMenu: menu,
			},
			createElement(DetailProbe),
			children,
		);
	};
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const render = async (
		showSpotlight = true,
		nextGame = mountedGame,
		nextLanguage = mountedLanguage,
	) => {
		mountedGame = nextGame;
		mountedLanguage = nextLanguage;
		await act(async () => {
			root.render(
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(
						GameAudioContext.Provider,
						{
							value: {
								playSfxEventFn: () => undefined,
								requestDetailMusicFn: () => undefined,
							},
						},
						createElement(
							GameMenuProvider,
							{},
							createElement(
								Boundary,
								{
									game: mountedGame,
								},
								createElement(
									GameLanguageContext,
									{
										value: mountedLanguage,
									},
									createElement(
										GamePackTranslationProvider,
										{
											config: mountedGame.config,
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
								),
							),
						),
					),
				),
			);
		});
	};
	await render();
	return {
		container,
		game: mountedGame,
		readSpawnState: () => registry.get(CheatItemSpawnCommandAtom(mountedGame)),
		render,
		readMenu: () => {
			if (menu === undefined) throw new Error("Missing Menu.");
			return menu;
		},
		readDetail: () => {
			if (detail === undefined) throw new Error("Missing Detail.");
			return detail;
		},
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
