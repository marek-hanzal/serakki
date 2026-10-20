// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { useGameMenuDialogController } from "~/game-menu/ui/useGameMenuDialogController";
import type { GameSession } from "~/game-session/type/GameSession";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { createTestGameSession } from "~test/support/createTestGameSession";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
const sessions: GameSession[] = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const session of sessions.splice(0)) await Effect.runPromise(session.disposeWithoutSaveFx);
	vi.restoreAllMocks();
	document.body.replaceChildren();
});

const createGameFn = async () => {
	const game = await createTestGameSession({
		config: prepareGameConfigFn(testGameDirectoryConfig),
		tickIntervalMs: 60_000,
	});
	sessions.push(game);
	return game;
};

const renderDialogFn = async () => {
	let game = await createGameFn();
	let menu: GameMenuControl | undefined;
	let completeFn: (() => void) | undefined;
	const Dialog = ({
		phase,
		game,
	}: {
		readonly phase: Exclude<GameMenuControl.Phase, "closed">;
		readonly game: GameSession;
	}) => {
		const controller = useGameMenuDialogController({
			phase,
			game,
		});
		completeFn = controller.completeMotionPhaseFn;
		return (
			<div ref={controller.overlayRef}>
				<button data-action="menu action">Menu action</button>
			</div>
		);
	};
	const Shell = ({ game }: { readonly game: GameSession }) => {
		menu = useGameMenuControl();
		return (
			<main
				data-ui="GameShell"
				tabIndex={-1}
			>
				<button data-action="board origin">Board origin</button>
				{menu.phase === "closed" ? null : (
					<Dialog
						game={game}
						phase={menu.phase}
					/>
				)}
			</main>
		);
	};
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	const renderFn = (next = game) => {
		game = next;
		root.render(
			<GameMenuProvider>
				<Shell game={game} />
			</GameMenuProvider>,
		);
	};
	await act(async () => renderFn());
	const shell = host.querySelector<HTMLElement>('[data-ui="GameShell"]');
	const origin = host.querySelector<HTMLButtonElement>('[data-action="board origin"]');
	if (shell === null || origin === null) throw new Error("Missing Board.");
	origin.focus();
	return {
		game,
		shell,
		origin,
		renderFn,
		unmountFn: () => root.render(null),
		readMenuFn: () => {
			if (menu === undefined) throw new Error("Missing Menu.");
			return menu;
		},
		readCompletionFn: () => {
			if (completeFn === undefined) throw new Error("Missing motion callback.");
			return completeFn;
		},
	};
};

it("rejects old entering and exiting callbacks after a host pause returns to the same phase", async () => {
	const h = await renderDialogFn();
	await act(async () => h.readMenuFn().openFn());
	const oldEnterFn = h.readCompletionFn();
	await act(async () => h.readMenuFn().closeFn());
	await act(async () => h.readMenuFn().openForSystemPauseFn());
	await act(async () => oldEnterFn());
	expect(h.readMenuFn().phase).toBe("entering");
	await act(async () => h.readCompletionFn()());
	expect(h.readMenuFn().phase).toBe("open");
	await act(async () => h.readMenuFn().closeFn());
	const oldExitFn = h.readCompletionFn();
	await act(async () => h.readMenuFn().openForSystemPauseFn());
	await act(async () => h.readCompletionFn()());
	await act(async () => h.readMenuFn().closeFn());
	await act(async () => oldExitFn());
	expect(h.readMenuFn().phase).toBe("exiting");
	await act(async () => h.readCompletionFn()());
	expect(h.readMenuFn().phase).toBe("closed");
});

it("retires old session callbacks while preserving Menu phase and the new session's focus", async () => {
	const h = await renderDialogFn();
	await act(async () => h.readMenuFn().openFn());
	const oldEnterFn = h.readCompletionFn();
	const successor = await createGameFn();
	await act(async () => h.renderFn(successor));
	await act(async () => oldEnterFn());
	expect(h.readMenuFn().phase).toBe("entering");
	await act(async () => h.readCompletionFn()());
	await act(async () => h.readMenuFn().closeFn());
	const oldExitFn = h.readCompletionFn();
	const replacement = await createGameFn();
	await act(async () => h.renderFn(replacement));
	const successorFocus = document.createElement("button");
	document.body.append(successorFocus);
	successorFocus.focus();
	await act(async () => oldExitFn());
	expect(h.readMenuFn().phase).toBe("exiting");
	expect(document.activeElement).toBe(successorFocus);
	await act(async () => h.readCompletionFn()());
	expect(h.readMenuFn().phase).toBe("closed");
	expect(document.activeElement).toBe(h.shell);
});

it("keeps metadata-wrapper motion alive and restores its original focus exactly once on accepted exit", async () => {
	const h = await renderDialogFn();
	await act(async () => h.readMenuFn().openFn());
	const enterFn = h.readCompletionFn();
	await act(async () =>
		h.renderFn({
			...h.game,
		}),
	);
	await act(async () => enterFn());
	expect(h.readMenuFn().phase).toBe("open");
	await act(async () => h.readMenuFn().closeFn());
	const restoreFn = vi.spyOn(h.origin, "focus");
	const exitFn = h.readCompletionFn();
	await act(async () => {
		exitFn();
		exitFn();
	});
	expect(h.readMenuFn().phase).toBe("closed");
	expect(document.activeElement).toBe(h.origin);
	expect(restoreFn).toHaveBeenCalledOnce();
});

it("never restores focus on unmount and rejects callbacks retained from the removed dialog", async () => {
	const h = await renderDialogFn();
	await act(async () => h.readMenuFn().openFn());
	await act(async () => h.readCompletionFn()());
	await act(async () => h.readMenuFn().closeFn());
	const exitFn = h.readCompletionFn();
	const successorShell = document.createElement("main");
	successorShell.dataset.ui = "GameShell";
	successorShell.tabIndex = -1;
	document.body.append(successorShell);
	successorShell.focus();
	const focusFn = vi.spyOn(successorShell, "focus");
	await act(async () => h.unmountFn());
	await act(async () => exitFn());
	expect(h.readMenuFn().readPhaseFn()).toBe("exiting");
	expect(focusFn).not.toHaveBeenCalled();
	expect(document.activeElement).toBe(successorShell);
});

it("falls back to the captured shell when its Board origin disappears, never another GameShell", async () => {
	const decoy = document.createElement("main");
	decoy.dataset.ui = "GameShell";
	decoy.tabIndex = -1;
	document.body.append(decoy);
	const h = await renderDialogFn();
	await act(async () => h.readMenuFn().openFn());
	await act(async () => h.readCompletionFn()());
	h.origin.remove();
	await act(async () => h.readMenuFn().closeFn());
	await act(async () => h.readCompletionFn()());
	expect(h.readMenuFn().phase).toBe("closed");
	expect(document.activeElement).toBe(h.shell);
});

it("keeps accepted host-action settlement separate from the in-flight entering animation", async () => {
	const h = await renderDialogFn();
	await act(async () => {
		expect(h.readMenuFn().beginActionFn("save")).toBe(true);
		h.readMenuFn().openForSystemPauseFn();
	});
	const enterFn = h.readCompletionFn();
	await act(async () => h.readMenuFn().completeActionFn("save"));
	await act(async () => enterFn());
	expect(h.readMenuFn().phase).toBe("open");
	expect(h.readMenuFn().activeAction).toBeNull();
});

it("does not return focus when a synchronous host pause reopens Menu during accepted exit publication", async () => {
	const h = await renderDialogFn();
	await act(async () => h.readMenuFn().openFn());
	await act(async () => h.readCompletionFn()());
	await act(async () => h.readMenuFn().closeFn());
	const restoreFn = vi.spyOn(h.origin, "focus");
	const menu = h.readMenuFn();
	const unsubscribeFn = menu.subscribeFn(() => {
		if (menu.readPhaseFn() === "closed") menu.openForSystemPauseFn();
	});
	await act(async () => h.readCompletionFn()());
	unsubscribeFn();
	expect(h.readMenuFn().phase).toBe("entering");
	expect(restoreFn).not.toHaveBeenCalled();
});
