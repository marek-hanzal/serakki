// @vitest-environment jsdom

import { RegistryContext } from "@effect/atom-react";
import { Deferred, Effect, Layer } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { gameMenuCommandAtom } from "~/game-menu/atom/gameMenuCommandAtom";
import type { GameMenuNavigation } from "~/game-menu/type/GameMenuNavigation";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuActions } from "~/game-menu/ui/useGameMenuActions";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import type { GameSession } from "~/game-session/type/GameSession";
import type { Game } from "~/installed-game/type/Game";
import type { PackageGameEngine } from "~/installed-game/type/PackageGameEngine";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { createTestGameSession } from "~test/support/createTestGameSession";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
const sessions: GameSession[] = [];

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(Layer.empty));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	vi.useRealTimers();
	for (const session of sessions.splice(0)) await Effect.runPromise(session.disposeWithoutSaveFx);
	document.body.replaceChildren();
});

const createGameFn = async (
	manualSaveFx: Game["manualSaveFx"],
	listSavesFx: Game["listSavesFx"],
) => {
	const config = prepareGameConfigFn(testGameDirectoryConfig);
	const session = await createTestGameSession({
		config,
		startPaused: true,
	});
	sessions.push(session);
	const game: Game = {
		...session,
		config,
		diagnosticSessionId: crypto.randomUUID(),
		directory: {
			packageId: "package:menu-feedback",
			contentHash: "content:menu-feedback",
			title: "Menu game",
			version: "1.0",
			serakki: "1.0",
			projectRevision: 1,
			source: "user",
		},
		saveKey: {
			packageId: "package:menu-feedback",
		},
		manualSaveFx,
		listSavesFx,
		prepareRestoreFx: () => Effect.succeed(Effect.void),
		resources: [],
		getResourceUrlFn: () => "blob:test",
	};
	return Effect.runSync(createGameEngineResourceFx(game)).game;
};

const renderActionsFn = async (game: PackageGameEngine, navigation: GameMenuNavigation) => {
	let actions: useGameMenuActions.Output | undefined;
	const Probe = () => {
		const menu = useGameMenuControl();
		actions = useGameMenuActions({
			game,
			navigation,
			phase: menu.phase,
		});
		return null;
	};
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	await act(async () => {
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<GameMenuProvider>
					<Probe />
				</GameMenuProvider>
			</RegistryContext.Provider>,
		);
	});
	return {
		readFn: () => {
			if (actions === undefined) throw new Error("Menu actions were not mounted.");
			return actions;
		},
		pressFn: (key: string) =>
			act(async () => {
				window.dispatchEvent(
					new KeyboardEvent("keydown", {
						key,
						cancelable: true,
					}),
				);
			}),
	};
};

it("supersedes settled save feedback with quick-load intent without releasing accepted work", async () => {
	const lookup = Deferred.makeUnsafe<void>();
	const rejected = new Error("Manual write denied");
	const manualSaveFn = vi
		.fn<() => Game["manualSaveFx"]>()
		.mockReturnValueOnce(Effect.fail(rejected))
		.mockReturnValue(Effect.void);
	const listSavesFn = vi.fn(() => Deferred.await(lookup).pipe(Effect.as([])));
	const loadFn = vi.fn(async () => undefined);
	const game = await createGameFn(Effect.suspend(manualSaveFn), Effect.suspend(listSavesFn));
	vi.useFakeTimers({
		toFake: [
			"Date",
			"setTimeout",
			"clearTimeout",
		],
	});
	const h = await renderActionsFn(game, {
		mainMenuFn: async () => undefined,
		hardResetFn: async () => undefined,
		loadFn,
	});
	await h.pressFn("F5");
	expect(h.readFn().pending).toBe(false);
	expect(h.readFn().status).toContain(rejected.message);
	const settledSave = RendererAtomRegistry.get(gameMenuCommandAtom(game));
	await act(async () => vi.advanceTimersByTimeAsync(4000));
	await h.pressFn("F9");
	expect(h.readFn().activeAction).toBe("load");
	expect(h.readFn().status).toBeNull();
	await act(async () => {
		h.readFn().requestSaveFn();
		h.readFn().requestLoadFn("manual");
	});
	await h.pressFn("F5");
	await h.pressFn("F9");
	expect(manualSaveFn).toHaveBeenCalledOnce();
	expect(listSavesFn).toHaveBeenCalledOnce();
	await act(async () => Effect.runSync(Deferred.succeed(lookup, undefined)));
	expect(h.readFn().pending).toBe(false);
	const loadFailure = h.readFn().status;
	expect(loadFailure).toContain("Manual save is unavailable.");
	expect(loadFailure).not.toContain(rejected.message);
	expect(loadFn).not.toHaveBeenCalled();
	expect(RendererAtomRegistry.get(gameMenuCommandAtom(game))).toBe(settledSave);
	expect(await Effect.runPromise(game.runFx(Effect.succeed("running")))).toBe("running");
	await act(async () => vi.advanceTimersByTimeAsync(1001));
	expect(h.readFn().status).toBe(loadFailure);
	await act(async () => vi.advanceTimersByTimeAsync(3999));
	expect(h.readFn().status).toBeNull();
	await h.pressFn("F5");
	expect(manualSaveFn).toHaveBeenCalledTimes(2);
	expect(h.readFn().status).toBe("Saved.");
	await act(async () => vi.advanceTimersByTimeAsync(5000));
	expect(h.readFn().status).toBeNull();
	expect(game.getFatalErrorFn()).toBeNull();
});
