// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";

import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { useGameMenuDialogController } from "~/game-menu/ui/useGameMenuDialogController";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { createGameEngineFixture } from "~test/game-presentation/support/createGameEngineFixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
const sessions: PlayableGame[] = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const session of sessions.splice(0)) await Effect.runPromise(session.disposeWithoutSaveFx);
	document.body.replaceChildren();
});

const createGameFn = async () => {
	const { game } = createGameEngineFixture();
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
		readonly game: PlayableGame;
	}) => {
		const controller = useGameMenuDialogController({
			phase,
			game,
			settingsOpen: false,
		});
		completeFn = controller.completeMotionPhaseFn;
		return (
			<div ref={controller.overlayRef}>
				<button data-action="menu action">Menu action</button>
			</div>
		);
	};
	const Shell = ({ game }: { readonly game: PlayableGame }) => {
		menu = useGameMenuControl();
		return (
			<main
				data-ui="GameShell"
				tabIndex={-1}
			>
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
			<GameMenuProvider keyboardEnabled>
				<Shell game={game} />
			</GameMenuProvider>,
		);
	};
	await act(async () => renderFn());
	return {
		game,
		renderFn,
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
	await act(async () => {
		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				cancelable: true,
			}),
		);
	});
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

it("retires old session callbacks without completing the new Menu phase", async () => {
	const h = await renderDialogFn();
	await act(async () => {
		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				cancelable: true,
			}),
		);
	});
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
	await act(async () => oldExitFn());
	expect(h.readMenuFn().phase).toBe("exiting");
	await act(async () => h.readCompletionFn()());
	expect(h.readMenuFn().phase).toBe("closed");
});

it("keeps the retained entering callback active across a metadata wrapper", async () => {
	const h = await renderDialogFn();
	await act(async () => {
		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				cancelable: true,
			}),
		);
	});
	const enterFn = h.readCompletionFn();
	await act(async () =>
		h.renderFn({
			...h.game,
		}),
	);
	await act(async () => enterFn());
	expect(h.readMenuFn().phase).toBe("open");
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
