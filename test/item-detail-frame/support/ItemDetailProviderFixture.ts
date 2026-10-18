import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { Effect } from "effect";
import { act, createElement, type ReactNode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, vi } from "vitest";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { GameSession } from "~/game-session/type/GameSession";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { ItemDetailProvider } from "~/item-detail-frame/ui/ItemDetailProvider";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

vi.mock("~/item-detail-read/fn/resolveItemDetailTargetFn", () => ({
	resolveItemDetailTargetFn: ({ itemId }: { readonly itemId: string }) =>
		itemId === "runtime:missing"
			? {
					kind: "unavailable",
				}
			: {
					itemId,
					kind: "available",
				},
}));

const roots: Array<ReturnType<typeof createRoot>> = [];
const sessions: GameSession[] = [];

export const openItemDetail = (
	control: ItemDetailControl,
	props: Parameters<ItemDetailControl["openItemDetailFx"]>[0],
) => Effect.runSync(control.openItemDetailFx(props));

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
	for (const session of sessions.splice(0)) await Effect.runPromise(session.disposeWithoutSaveFx);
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

const createGameFn = async (config = prepareGameConfigFn(testGameDirectoryConfig)) => {
	const session = await createTestGameSession({
		config,
		tickIntervalMs: 60_000,
	});
	sessions.push(session);
	return Effect.runSync(
		createGameEngineResourceFx({
			...session,
			config,
			resources: [],
			getResourceUrlFn: (id: string) => id,
		}),
	).game;
};

export const renderProvider = async (
	initialGame: Partial<GameEngine> = {},
	children?: ReactNode,
) => {
	const providerGame = await createGameFn(initialGame.config);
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
