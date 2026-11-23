// long-file: 279 lines; one CheatItemSpotlight render harness: hoisted worker mock, engine fixtures, provider tree and DOM helpers share one mock state, registry set and root list.
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";
import { GameLanguageContext } from "~/game-language/ui/GameLanguageContext";
import { GamePackTranslationProvider } from "~/game-presentation/ui/GamePackTranslationProvider";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, vi } from "vitest";

import { CheatAvailabilityAtom } from "~/settings/atom/CheatAvailabilityAtom";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { ItemDetailProvider } from "~/item-detail-frame/ui/ItemDetailProvider";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { createGameEngineFixture } from "~test/game-presentation/support/createGameEngineFixture";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { CheatItemSpotlight } from "~/game-cheat/ui/CheatItemSpotlight";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const state = vi.hoisted(() => ({
	spawn: vi.fn(),
}));

export const spotlightState = state;

vi.mock("~/game-worker/fx/requestGameWorkerFx", async () => {
	const { Effect } = await import("effect");
	return {
		requestGameWorkerFx: ({
			request,
		}: {
			readonly request: {
				readonly op: string;
				readonly payload: {
					readonly itemUid: number;
				};
			};
		}) =>
			Effect.sync(() => {
				if (request.op !== "item.spawn") throw new Error("Unexpected Worker operation.");
				state.spawn(request.payload.itemUid);
			}),
	};
});
const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
let registry: AtomRegistry.AtomRegistry;

const sessions: GameEngine[] = [];

export const createGame = async (): Promise<GameEngine> => {
	const base = createJobTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			201: {
				...base.items[U.water],
				uid: 201,
				title: "Alpha",
				conditions: [],
			},
			202: {
				...base.items[U.water],
				uid: 202,
				title: "Beta",
				conditions: [],
			},
		},
		translations: {
			cs: [
				{
					target: {
						type: "item",
						itemUid: 202,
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
						itemUid: 202,
						field: "title",
					},
					value: "Beta",
					translation: "梨",
				},
			],
		},
	});
	const fixture = createGameEngineFixture(prepareGameConfigFn(config));
	sessions.push(fixture.game);
	return fixture.game;
};

afterAll(() => RendererRuntime.dispose());

export const beforeEachSpotlightTest = () => {
	if (!RendererRuntime.isInstalledFn()) Effect.runSync(RendererRuntime.installFx(Layer.empty));
	registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	registry.set(CheatAvailabilityAtom, true);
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
}

export const renderSpotlight = async ({
	alwaysAvailable,
	game,
	language = "en",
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
							},
						},
						createElement(
							GameMenuProvider,
							{
								keyboardEnabled: true,
							},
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
										showSpotlight
											? createElement(CheatItemSpotlight, {
													alwaysAvailable,
													game: mountedGame,
												})
											: null,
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
