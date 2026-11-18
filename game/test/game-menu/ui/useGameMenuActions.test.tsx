// @vitest-environment jsdom

import { RegistryContext } from "@effect/atom-react";
import { Cause, Deferred, Effect, Layer } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { gameMenuCommandAtom } from "~/game-menu/atom/gameMenuCommandAtom";
import type { GameMenuNavigation } from "~/game-menu/type/GameMenuNavigation";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuActions } from "~/game-menu/ui/useGameMenuActions";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import type { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";
import type { Game } from "~/installed-game/type/Game";
import type { PackageGameEngine } from "~/installed-game/type/PackageGameEngine";
import { createInstalledGameFixture } from "~test/installed-game/support/createInstalledGameFixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
const sessions: Game[] = [];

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
	const { game } = createInstalledGameFixture({
		manualSaveFx,
		listSavesFx,
	});
	sessions.push(game);
	return game;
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
	const rejected = {
		code: "save-failed",
		message: "Manual write denied",
	} satisfies GameWorkerErrorSchema.Type;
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
		captureLoadAdmissionFn: () => () => true,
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
	expect(game.getStatusFn().lifecycle).toBe("active");
	await act(async () => vi.advanceTimersByTimeAsync(1001));
	expect(h.readFn().status).toBe(loadFailure);
	await act(async () => vi.advanceTimersByTimeAsync(3999));
	expect(h.readFn().status).toBeNull();
	await h.pressFn("F5");
	expect(manualSaveFn).toHaveBeenCalledTimes(2);
	expect(h.readFn().status).not.toBeNull();
	await act(async () => vi.advanceTimersByTimeAsync(5000));
	expect(h.readFn().status).toBeNull();
	expect(game.getFatalErrorFn()).toBeNull();
});

it("admits quick-load only while the captured navigation visit stays current", async () => {
	const lookup = Deferred.makeUnsafe<void>();
	const listSavesFn = vi.fn(() =>
		Deferred.await(lookup).pipe(
			Effect.as([
				{
					slot: "manual" as const,
					savedAt: 1_700_000_000_000,
				},
			]),
		),
	);
	const game = await createGameFn(Effect.void, Effect.suspend(listSavesFn));
	const loadFn = vi.fn(async () => undefined);
	let visit: object | undefined;
	const h = await renderActionsFn(game, {
		captureLoadAdmissionFn: () => {
			const capturedVisit = visit;
			return () => capturedVisit !== undefined && capturedVisit === visit;
		},
		mainMenuFn: async () => undefined,
		hardResetFn: async () => undefined,
		loadFn,
	});

	await h.pressFn("F9");
	expect(listSavesFn).not.toHaveBeenCalled();
	expect(h.readFn().pending).toBe(false);

	visit = {};
	await h.pressFn("F9");
	expect(listSavesFn).toHaveBeenCalledOnce();
	visit = {};
	expect(h.readFn().activeAction).toBe("load");
	expect(game.presentation.isRetiredFn()).toBe(false);
	await act(async () => Effect.runSync(Deferred.succeed(lookup, undefined)));

	expect(loadFn).not.toHaveBeenCalled();
	expect(h.readFn().pending).toBe(false);
	expect(game.getStatusFn().lifecycle).toBe("active");
});

it("presents rejected save validation without retiring the Game or blocking quick-save", async () => {
	const rejected = {
		code: "admission-rejected",
		message: "Saved state refers to an unavailable Item.",
	} satisfies GameWorkerErrorSchema.Type;
	const manualSaveFn = vi.fn(() => undefined);
	const game = await createGameFn(
		Effect.sync(manualSaveFn),
		Effect.succeed([
			{
				slot: "manual",
				savedAt: 1_700_000_000_000,
			},
		]),
	);
	const loadFn = vi.fn(() => Promise.reject(Cause.fail(rejected)));
	const h = await renderActionsFn(game, {
		captureLoadAdmissionFn: () => () => true,
		mainMenuFn: async () => undefined,
		hardResetFn: async () => undefined,
		loadFn,
	});

	await h.pressFn("F9");
	expect(loadFn).toHaveBeenCalledExactlyOnceWith("manual");
	expect(h.readFn().status).toContain(rejected.message);
	expect(h.readFn().pending).toBe(false);
	expect(game.presentation.isRetiredFn()).toBe(false);
	expect(game.getStatusFn().lifecycle).toBe("active");
	expect(game.failStopFn).not.toHaveBeenCalled();
	expect(game.getFatalErrorFn()).toBeNull();

	await h.pressFn("F5");
	expect(manualSaveFn).toHaveBeenCalledOnce();
	expect(h.readFn().status).not.toContain(rejected.message);
	expect(h.readFn().pending).toBe(false);
});
