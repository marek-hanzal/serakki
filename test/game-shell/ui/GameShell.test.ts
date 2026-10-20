import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Effect } from "effect";
import { act, createElement, type ReactNode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi, beforeAll, afterAll } from "vitest";

import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import type { GameSession } from "~/game-session/type/GameSession";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { PlayableGameShell } from "~/game-shell/ui/PlayableGameShell";
import { GameEngineContext } from "~/game-presentation/context/GameEngineContext";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";

vi.mock("~/item-detail-read/fn/resolveItemDetailTargetFn", () => ({
	resolveItemDetailTargetFn: ({ itemId }: { readonly itemId: string }) => ({
		itemId,
		kind: "available",
	}),
}));

vi.mock("~/game-scene/ui/PixiGameProvider", () => ({
	PixiGameProvider: ({ children }: { readonly children?: ReactNode }) => children,
}));

vi.mock("~/item-detail/ui/ItemDetailModal", () => ({
	ItemDetailModal: () => null,
}));

vi.mock("~/game-menu/ui/GameMenu", () => ({
	GameMenu: () => null,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const sessions: GameSession[] = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const session of sessions.splice(0)) await Effect.runPromise(session.disposeWithoutSaveFx);
	document.body.replaceChildren();
});

const ItemDetailProbe = ({
	onControl,
}: {
	readonly onControl: (control: ItemDetailControl) => void;
}) => {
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

const GameMenuProbe = ({
	onControl,
}: {
	readonly onControl: (control: GameMenuControl) => void;
}) => {
	const control = useGameMenuControl();
	useEffect(
		() => onControl(control),
		[
			control,
			onControl,
		],
	);
	return null;
};

const renderShell = async () => {
	const session = await createTestGameSession({
		config: prepareGameConfigFn(testGameDirectoryConfig),
		tickIntervalMs: 60_000,
	});
	sessions.push(session);
	const game = Effect.runSync(
		createGameEngineResourceFx({
			...session,
			config: prepareGameConfigFn(testGameDirectoryConfig),
			resources: [],
			getResourceUrlFn: (id: string) => id,
		}),
	).game;
	let itemDetail: ItemDetailControl | undefined;
	let gameMenu: GameMenuControl | undefined;
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	await act(async () => {
		root.render(
			createElement(
				GameAudioContext.Provider,
				{
					value: {
						playSfxEventFn: vi.fn(),
						requestDetailMusicFn: vi.fn(),
					},
				},
				createElement(
					GameEngineContext.Provider,
					{
						value: game,
					},
					createElement(
						PlayableGameShell,
						{
							menu: createElement(GameMenuProbe, {
								onControl: (next) => {
									gameMenu = next;
								},
							}),
							routePresentation: "embedded",
						},
						createElement(ItemDetailProbe, {
							onControl: (next) => {
								itemDetail = next;
							},
						}),
					),
				),
			),
		);
	});
	return {
		readGameMenu: () => {
			if (gameMenu === undefined) throw new Error("Missing Game Menu control.");
			return gameMenu;
		},
		readItemDetail: () => {
			if (itemDetail === undefined) throw new Error("Missing Item Detail control.");
			return itemDetail;
		},
	};
};

describe("Playable Game shell overlay precedence", () => {
	it("rejects runtime and definition opens in the same tick throughout Game Menu motion", async () => {
		const { readGameMenu, readItemDetail } = await renderShell();
		const detail = readItemDetail();
		const assertBlockedFn = () => {
			expect(
				Effect.runSync(
					detail.openItemDetailFx({
						itemId: "runtime:first",
					}),
				),
			).toBe(false);
			expect(
				Effect.runSync(
					detail.openItemDefinitionDetailFx({
						itemUid: "water",
					}),
				),
			).toBe(false);
		};
		await act(async () => {
			readGameMenu().openFn();
			assertBlockedFn();
		});
		await act(async () => {
			readGameMenu().completeEnterFn();
			assertBlockedFn();
			readGameMenu().closeFn();
			assertBlockedFn();
		});
		await act(async () => {
			readGameMenu().completeExitFn();
			expect(
				Effect.runSync(
					detail.openItemDetailFx({
						itemId: "runtime:first",
					}),
				),
			).toBe(true);
		});
	});

	it("yields Item Detail to Game Menu without returning focus to the Board", async () => {
		const { readGameMenu, readItemDetail } = await renderShell();
		await act(async () => {
			Effect.runSync(
				readItemDetail().openItemDetailFx({
					itemId: "runtime:first",
				}),
			);
		});
		const entering = readItemDetail().state;
		if (entering.phase !== "entering") throw new Error("Expected entering state.");
		await act(async () =>
			Effect.runSync(readItemDetail().completeEnterFx(entering.generation)),
		);

		await act(async () => {
			readGameMenu().openFn();
			await Promise.resolve();
		});

		expect(readGameMenu().phase).toBe("entering");
		expect(readItemDetail().state).toMatchObject({
			phase: "exiting",
			restoreFocus: false,
		});
	});
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});

afterAll(() => RendererRuntime.dispose());
