import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { Effect } from "effect";
import { act, createElement, type ReactNode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, vi } from "vitest";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import { createGameEngineFixture } from "~test/game-presentation/support/createGameEngineFixture";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { ItemDetailProvider } from "~/item-detail-frame/ui/ItemDetailProvider";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const games: GameEngine[] = [];

export const openItemDetail = (
	control: ItemDetailControl,
	props: Parameters<ItemDetailControl["openItemDetailFx"]>[0],
) => Effect.runPromise(control.openItemDetailFx(props));

export const completeEnter = (control: ItemDetailControl, generation: number) =>
	Effect.runSync(control.completeEnterFx(generation));

export const completeExit = (control: ItemDetailControl, generation: number) =>
	Effect.runSync(control.completeExitFx(generation));

export const close = (
	control: ItemDetailControl,
	props?: Parameters<ItemDetailControl["closeFx"]>[0],
) => Effect.runPromise(control.closeFx(props));

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const game of games.splice(0)) await Effect.runPromise(game.disposeWithoutSaveFx);
	document.body.replaceChildren();
});

const Probe = ({ onControl }: { readonly onControl: (control: ItemDetailControl) => void }) => {
	const control = useItemDetailControl();
	useEffect(
		() => onControl(control),
		[
			control,
			onControl,
		],
	);
	return null;
};

const createFixtureFn = (config = prepareGameConfigFn(testGameDirectoryConfig)) => {
	const fixture = createGameEngineFixture(config);
	games.push(fixture.game);
	return fixture;
};
const createGameFn = async (config = prepareGameConfigFn(testGameDirectoryConfig)) =>
	createFixtureFn(config).game;

export const renderProvider = async (
	initialGame: Partial<GameEngine> = {},
	children?: ReactNode,
) => {
	const fixture = createFixtureFn(initialGame.config);
	const providerGame = fixture.game;
	let control: ItemDetailControl | undefined;
	const playSfxEventFn = vi.fn();
	const requestDetailMusicFn = vi.fn();
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const render = (game: Partial<GameEngine> = providerGame) =>
		root.render(
			createElement(
				GameAudioContext.Provider,
				{
					value: {
						playSfxEventFn,
						requestDetailMusicFn,
					},
				},
				createElement(
					ItemDetailProvider,
					{
						game: {
							...providerGame,
							...game,
						},
					},
					createElement(Probe, {
						onControl: (next) => {
							control = next;
						},
					}),
					children,
				),
			),
		);
	await act(async () => render(initialGame));
	return {
		...fixture,
		readControl: () => {
			if (control === undefined) throw new Error("Missing Item Detail control.");
			return control;
		},
		playSfxEventFn,
		requestDetailMusicFn,
		createGameFn,
		game: providerGame,
		render,
		unmount: () => root.render(null),
	};
};
