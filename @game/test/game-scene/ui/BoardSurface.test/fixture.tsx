// long-file: 253 lines; one BoardSurface harness: real Menu, Detail, interaction and Game owners plus the stubbed scene runtime are shared by every acquisition, admission and activation scenario.
import { Deferred, Effect } from "effect";
import { act, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, vi } from "vitest";

import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { GameEngineContext } from "~/game-presentation/context/GameEngineContext";
import { createGameInteractionControlFx } from "~/tile-interaction/fx/createGameInteractionControlFx";
import type { GameInteractionControl } from "~/tile-interaction/type/GameInteractionControl";
import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import type { createMainRuntimeFx } from "~/game-scene/fx/createMainRuntimeFx";
import { BoardSurface } from "~/game-scene/ui/BoardSurface";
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

type CreateMainRuntimeProps = Parameters<typeof createMainRuntimeFx>[0];

const sceneState = vi.hoisted(() => ({
	callbacks: Array<() => void>(),
	activations: Array<{
		readonly item: unknown;
		readonly onOpenFx: Effect.Effect<void>;
	}>(),
	createRuntimeFx: (_props: never): Effect.Effect<unknown, unknown> => {
		throw new Error("Missing scene runtime.");
	},
}));
export const observers = sceneState;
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
// Scene acquisition keys on capability identity, so the harness keeps one stable texture owner.
const textures = {};
vi.mock("~/game-scene/ui/useGameSceneRuntime", () => ({
	useGameSceneRuntime: () => ({
		interaction,
		textures,
	}),
}));
const audio = {
	playSfxEventFn: () => undefined,
};
// The canvas owner is native; this harness proves only the React lifetime around its acquisition.
vi.mock("~/game-scene/fx/createMainRuntimeFx", () => ({
	createMainRuntimeFx: (props: never) => Effect.suspend(() => sceneState.createRuntimeFx(props)),
}));
// Activation admission has its own Atom owner; the surface only forwards exact identity to it.
vi.mock("~/tile-interaction/atom/TileItemActivationAtom", async () => {
	const Atom = await import("effect/reactivity/Atom");
	const activation = Atom.writable(
		() => new Set<number>(),
		(_context, command: (typeof sceneState.activations)[number]) => {
			sceneState.activations.push(command);
		},
	);
	return {
		TileItemActivationAtom: () => activation,
	};
});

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
	sceneState.activations.length = 0;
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
	const control = Effect.runSync(createGameInteractionControlFx());
	const registration = {
		registered: 0,
		unregistered: 0,
	};
	interaction = {
		...control,
		registerFx: (scene) =>
			control.registerFx(scene).pipe(
				Effect.map((unregisterFn) => {
					if (unregisterFn === null) return null;
					registration.registered += 1;
					return () => {
						registration.unregistered += 1;
						unregisterFn();
					};
				}),
			),
	};
	const runtimes: Array<{
		readonly props: CreateMainRuntimeProps;
		readonly blocks: boolean[];
		readonly closeFn: ReturnType<typeof vi.fn>;
		readonly interruptedFn: ReturnType<typeof vi.fn>;
		readonly blockFailure: {
			cause?: unknown;
		};
	}> = [];
	const readyFn = vi.fn(() => {
		if (readyDefect !== undefined) throw readyDefect;
		return () => undefined;
	});
	sceneState.createRuntimeFx = (props: CreateMainRuntimeProps) =>
		Effect.gen(function* () {
			const blockFailure: {
				cause?: unknown;
			} = {};
			const instance = {
				props,
				blocks: Array<boolean>(),
				closeFn: vi.fn(),
				interruptedFn: vi.fn(),
				blockFailure,
			};
			runtimes.push(instance);
			if (acquisition !== undefined)
				yield* Deferred.await(acquisition).pipe(
					Effect.onInterrupt(() => Effect.sync(instance.interruptedFn)),
				);
			return {
				cancelInteractionFx: Effect.void,
				setInteractionBlockedFx: (blocked: boolean) =>
					Effect.sync(() => {
						if (instance.blockFailure.cause !== undefined)
							throw instance.blockFailure.cause;
						instance.blocks.push(blocked);
					}),
				closeFx: Effect.sync(instance.closeFn),
			};
		});
	const Scene = () => {
		detail = useItemDetailControl();
		return <BoardSurface onRuntimeReadyFn={readyFn} />;
	};
	const Boundary = ({ game }: { readonly game: GameEngine }) => {
		menu = useGameMenuControl();
		return (
			<ItemDetailProvider
				game={game}
				gameMenu={menu}
			>
				<Scene />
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
			<GameAudioContext.Provider value={audio}>
				<GameEngineContext value={game}>
					<GameMenuProvider keyboardEnabled>
						<Boundary game={game} />
					</GameMenuProvider>
				</GameEngineContext>
			</GameAudioContext.Provider>,
		);
	};
	await act(async () => renderFn());
	return {
		interaction,
		registration,
		game,
		readyFn,
		runtimes,
		renderFn,
		activations: sceneState.activations,
		unmountFn: () => root.unmount(),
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
