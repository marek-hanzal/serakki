import { Deferred, Effect } from "effect";
import { act, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { createGameInteractionControlFx } from "~/tile-interaction/fx/createGameInteractionControlFx";
import type { GameInteractionControl } from "~/tile-interaction/type/GameInteractionControl";
import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { useBoardRuntime } from "~/game-scene/ui/useBoardRuntime";
import { ItemDetailProvider } from "~/item-detail-frame/ui/ItemDetailProvider";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import {
	GameDirectoryTestUids as U,
	testGameDirectoryConfig,
} from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { createGameWorkerClientFixture } from "~test/game-presentation/support/createGameWorkerClientFixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const observerState = vi.hoisted(() => ({
	callbacks: Array<() => void>(),
}));
export const observers = observerState;
// Retain real owner notifications solely to replay an already-detached callback after retirement.
vi.mock("~/game-menu/ui/useGameMenuControl", async (importOriginal) => {
	const original = await importOriginal<typeof import("~/game-menu/ui/useGameMenuControl")>();
	return {
		...original,
		useGameMenuControl: () => {
			const control = original.useGameMenuControl();
			const subscribeFn = useCallback(
				(notifyFn: () => void) => {
					observers.callbacks.push(notifyFn);
					return control.subscribeFn(notifyFn);
				},
				[
					control.subscribeFn,
				],
			);
			return {
				...control,
				subscribeFn,
			};
		},
	};
});
let interaction: GameInteractionControl;
vi.mock("~/game-scene/ui/useGameSceneRuntime", () => ({
	useGameSceneRuntime: () => ({
		interaction,
	}),
}));

const roots: Array<ReturnType<typeof createRoot>> = [];
const games: GameEngine[] = [];
beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
		await RendererRuntime.runPromise(Effect.yieldNow);
	});
	for (const game of games.splice(0)) await Effect.runPromiseExit(game.disposeWithoutSaveFx);
	observers.callbacks.length = 0;
	document.body.replaceChildren();
});

export const createGameFn = async () => {
	const config = prepareGameConfigFn(testGameDirectoryConfig);
	const { client } = createGameWorkerClientFixture({
		itemUid: U.water,
		materialUid: U.waterMaterial,
	});
	const game = Effect.runSync(
		createGameEngineResourceFx({
			...client,
			config,
			resources: [],
			getResourceUrlFn: (uid) => String(uid),
			disposeFx: Effect.promise(() => client.closeFn("flush")),
			disposeWithoutSaveFx: Effect.promise(() => client.closeFn("discard")),
		}),
	).game;
	games.push(game);
	return game;
};

export const renderBoardFn = async ({
	acquisition,
	readyDefect,
}: {
	readonly acquisition?: Deferred.Deferred<void>;
	readonly readyDefect?: Error;
} = {}) => {
	let game = await createGameFn();
	let menu: GameMenuControl | undefined;
	let detail: ItemDetailControl | undefined;
	interaction = Effect.runSync(createGameInteractionControlFx());
	const runtimes: Array<{
		readonly blocks: boolean[];
		readonly closeFn: ReturnType<typeof vi.fn>;
		readonly blockFailure: {
			cause?: unknown;
		};
		readonly closing: {
			waitFx?: Effect.Effect<void>;
		};
	}> = [];
	const readyFn = vi.fn(() => {
		if (readyDefect !== undefined) throw readyDefect;
		return () => undefined;
	});
	const createRuntimeFx = (_host: HTMLElement) =>
		Effect.gen(function* () {
			const blockFailure: {
				cause?: unknown;
			} = {};
			const closing: {
				waitFx?: Effect.Effect<void>;
			} = {};
			const instance = {
				blocks: Array<boolean>(),
				closeFn: vi.fn(),
				blockFailure,
				closing,
			};
			runtimes.push(instance);
			if (acquisition !== undefined) yield* Deferred.await(acquisition);
			return {
				cancelInteractionFx: Effect.void,
				setInteractionBlockedFx: (blocked: boolean) =>
					Effect.sync(() => {
						if (instance.blockFailure.cause !== undefined)
							throw instance.blockFailure.cause;
						instance.blocks.push(blocked);
					}),
				closeFx: Effect.sync(instance.closeFn).pipe(
					Effect.andThen(Effect.suspend(() => instance.closing.waitFx ?? Effect.void)),
				),
			};
		});
	const Scene = ({ game }: { readonly game: GameEngine }) => {
		detail = useItemDetailControl();
		const { hostRef } = useBoardRuntime({
			createRuntimeFx,
			game,
			onRuntimeReadyFn: readyFn,
		});
		return <div ref={hostRef} />;
	};
	const Boundary = ({ game }: { readonly game: GameEngine }) => {
		menu = useGameMenuControl();
		return (
			<ItemDetailProvider
				game={game}
				gameMenu={menu}
			>
				<Scene game={game} />
			</ItemDetailProvider>
		);
	};
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	const renderFn = (next = game) => {
		game = next;
		root.render(
			<GameAudioContext.Provider
				value={{
					playSfxEventFn: () => undefined,
				}}
			>
				<GameMenuProvider>
					<Boundary game={game} />
				</GameMenuProvider>
			</GameAudioContext.Provider>,
		);
	};
	await act(async () => renderFn());
	return {
		interaction,
		game,
		readyFn,
		runtimes,
		renderFn,
		unmountFn: () => root.render(null),
		readMenuFn: () => {
			if (menu === undefined) throw new Error("Missing Menu.");
			return menu;
		},
		readDetailFn: () => {
			if (detail === undefined) throw new Error("Missing Detail.");
			return detail;
		},
	};
};
