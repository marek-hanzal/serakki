// long-file: 280 lines; one action-claim regression group: panel receipts, navigation admission, reset confirmation and navigation failure all prove the exact-Game claim and its retirement.
// @vitest-environment jsdom
import { Cause, Effect } from "effect";
import { act, createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import * as GameMenuDialogModule from "~/game-menu/ui/GameMenuDialog";
import type { useGameMenuActions } from "~/game-menu/ui/useGameMenuActions";
import {
	buttonByText,
	createGame,
	createLiveGameFn,
	deferred,
	openMenu,
	renderMenu,
} from "./GameMenu.test/fixture";

vi.mock("motion/react", async () => import("~test/primitive/support/motionReactMock"));

describe("GameMenu", () => {
	it("keeps Settings and Cheats on the same Board and retires covered commands and card receipts", async () => {
		let actions: useGameMenuActions.Output | undefined;
		const Dialog = GameMenuDialogModule.GameMenuDialog;
		vi.spyOn(GameMenuDialogModule, "GameMenuDialog").mockImplementation((props) => {
			actions = props.actions;
			return createElement(Dialog, props);
		});
		const game = await createLiveGameFn(Effect.succeed([]));
		const saveFn = vi.fn();
		const { container, router } = await renderMenu({
			game: {
				...game,
				manualSaveFx: Effect.sync(saveFn),
			},
			cheatsAvailable: true,
		});
		const board = container.querySelector("#game-surface");
		const location = router.state.location.href;
		await openMenu(container);
		const trigger = buttonByText(container, "Settings");
		const covered = actions;
		if (covered === undefined) throw new Error("Missing menu actions.");
		await act(async () => trigger.click());
		const card = container.querySelector<HTMLElement>('[data-ui="GameMenuSettings"]');
		if (card === null || actions === undefined) throw new Error("Missing Settings card.");
		const oldBackFn = actions.closePanelFn;
		expect(router.state.location.href).toBe(location);
		expect(container.querySelector("#game-surface")).toBe(board);
		expect(container.querySelector('[data-phase="open"]')).not.toBeNull();
		const shortcuts = [
			"F5",
			"F9",
		].map(
			(key) =>
				new KeyboardEvent("keydown", {
					key,
					bubbles: true,
					cancelable: true,
				}),
		);
		await act(async () => {
			covered.requestSaveFn();
			covered.requestMainMenuFn();
			for (const event of shortcuts) card.dispatchEvent(event);
		});
		expect(shortcuts.every((event) => event.defaultPrevented)).toBe(true);
		expect(saveFn).not.toHaveBeenCalled();
		expect(router.state.location.href).toBe(location);
		await act(async () =>
			card.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
					cancelable: true,
				}),
			),
		);
		await vi.waitFor(() =>
			expect(container.querySelector('[data-ui="GameMenuSettings"]')).toBeNull(),
		);
		expect(container.querySelector('[data-phase="open"]')).not.toBeNull();
		expect(document.activeElement).toBe(trigger);
		await act(async () => trigger.click());
		await act(async () => {
			expect(oldBackFn()).toBe(false);
		});
		expect(container.querySelector('[data-ui="GameMenuSettings"]')).not.toBeNull();
		expect(router.state.location.href).toBe(location);
		const secondSettingsBackFn = actions.closePanelFn;
		await act(async () => secondSettingsBackFn());
		const cheatsTrigger = buttonByText(container, "Cheats");
		await act(async () => cheatsTrigger.click());
		const cheatsCard = container.querySelector<HTMLElement>('[data-ui="GameMenuCheats"]');
		if (!cheatsCard) throw new Error("Missing Cheats card.");
		const oldCheatsBackFn = actions.closePanelFn;
		await act(async () => {
			expect(secondSettingsBackFn()).toBe(false);
			covered.requestSaveFn();
			covered.openSettingsFn();
			for (const key of [
				"F5",
				"F9",
			]) {
				const event = new KeyboardEvent("keydown", {
					key,
					bubbles: true,
					cancelable: true,
				});
				cheatsCard.dispatchEvent(event);
				expect(event.defaultPrevented).toBe(true);
			}
		});
		expect(saveFn).not.toHaveBeenCalled();
		expect(router.state.location.href).toBe(location);
		expect(container.querySelector("#game-surface")).toBe(board);
		expect(container.querySelector('[data-ui="GameMenu"]')?.hasAttribute("inert")).toBe(true);
		const back = cheatsCard.querySelector<HTMLButtonElement>('[data-action="close cheats"]');
		if (!back) throw new Error("Missing card Back.");
		await act(async () => back.click());
		expect(container.querySelector('[data-ui="GameMenuCheats"]')).toBeNull();
		expect(document.activeElement).toBe(cheatsTrigger);
		await act(async () => trigger.click());
		await act(async () => expect(oldCheatsBackFn()).toBe(false));
		expect(container.querySelector('[data-ui="GameMenuSettings"]')).not.toBeNull();
	});

	it("retires navigation admission on Game replacement without settling a successor's claim", async () => {
		const departed = deferred();
		const successor = deferred();
		const mainMenuFn = vi
			.fn<() => Promise<void>>()
			.mockImplementationOnce(() => departed.promise)
			.mockImplementationOnce(() => successor.promise);
		const { container, setGameFn } = await renderMenu({
			navigation: {
				captureLoadAdmissionFn: () => () => true,
				mainMenuFn,
				loadFn: async () => undefined,
				hardResetFn: async () => undefined,
			},
		});
		await openMenu(container);
		await act(async () => buttonByText(container, "Main Menu").click());
		await act(async () => setGameFn(createGame()));
		expect(buttonByText(container, "Main Menu").disabled).toBe(false);
		await act(async () => buttonByText(container, "Main Menu").click());
		expect(mainMenuFn).toHaveBeenCalledTimes(2);
		await act(async () => {
			departed.resolve();
			await departed.promise;
		});
		expect(buttonByText(container, "Save").disabled).toBe(true);
		await act(async () => {
			successor.resolve();
			await successor.promise;
		});
		expect(buttonByText(container, "Save").disabled).toBe(false);
	});

	it("rejects retired handlers and the exact cancelled reset confirmation before UI rerenders", async () => {
		let actions: useGameMenuActions.Output | undefined;
		const Dialog = GameMenuDialogModule.GameMenuDialog;
		vi.spyOn(GameMenuDialogModule, "GameMenuDialog").mockImplementation((props) => {
			actions = props.actions;
			return createElement(Dialog, props);
		});
		const mainMenuFn = vi.fn(async () => undefined);
		const hardResetFn = vi.fn(async () => undefined);
		const saveFn = vi.fn();
		const { container, setGameFn } = await renderMenu({
			game: createGame(Effect.sync(saveFn)),
			navigation: {
				captureLoadAdmissionFn: () => () => true,
				mainMenuFn,
				loadFn: async () => undefined,
				hardResetFn,
			},
		});
		await openMenu(container);
		if (actions === undefined) throw new Error("Expected menu actions.");
		const unconfirmedResetFn = actions.requestHardResetFn;
		await act(async () => buttonByText(container, "Start over").click());
		const cancelled = actions;
		await act(async () => {
			cancelled.setConfirmingResetFn(false);
			cancelled.requestHardResetFn();
			unconfirmedResetFn();
		});
		expect(hardResetFn).not.toHaveBeenCalled();
		await act(async () => buttonByText(container, "Start over").click());
		await act(async () => cancelled.requestHardResetFn());
		expect(hardResetFn).not.toHaveBeenCalled();
		const retired = actions;
		await act(async () => setGameFn(createGame()));
		await act(async () => {
			retired.requestHardResetFn();
			retired.requestMainMenuFn();
			retired.requestSaveFn();
		});
		expect(mainMenuFn).not.toHaveBeenCalled();
		expect(hardResetFn).not.toHaveBeenCalled();
		expect(saveFn).not.toHaveBeenCalled();
		expect(buttonByText(container, "Save").disabled).toBe(false);
	});

	it.each([
		[
			"mixed failure",
			Cause.combine(
				Cause.fail("Navigation rejected"),
				Cause.combine(Cause.die(new Error("Navigation defect")), Cause.interrupt(42)),
			),
			true,
		],
		[
			"interruption",
			Cause.interrupt(42),
			false,
		],
	] as const)(
		"raises the complete navigation %s Cause with the exact Game lifecycle",
		async (_name, cause, fatal) => {
			const game = await createLiveGameFn(Effect.succeed([]));
			const failStopFn = vi.spyOn(game, "failStopFn");
			const { container, caughtFn } = await renderMenu({
				game,
				navigation: {
					captureLoadAdmissionFn: () => () => true,
					mainMenuFn: () => Promise.reject(cause),
					loadFn: async () => undefined,
					hardResetFn: async () => undefined,
				},
			});
			await openMenu(container);
			await act(async () => buttonByText(container, "Main Menu").click());
			expect(caughtFn).toHaveBeenCalledOnce();
			expect(caughtFn.mock.calls[0][0]).toBe(cause);
			if (fatal) expect(failStopFn).toHaveBeenCalledExactlyOnceWith("presentation", cause);
			else expect(failStopFn).not.toHaveBeenCalled();
			expect(container.querySelector('[data-ui="GameSaveNotice"]')).toBeNull();
		},
	);

	it("does not publish a departed Game's late navigation failure into its replacement", async () => {
		const failure = Cause.combine(
			Cause.fail("Departed Game navigation failed"),
			Cause.die(new Error("Retired navigation defect")),
		);
		const gate = deferred();
		const original = createGame();
		const replacement = createGame();
		const originalFailStopFn = vi.spyOn(original, "failStopFn");
		const replacementFailStopFn = vi.spyOn(replacement, "failStopFn");
		const mainMenuFn = vi.fn(async () => {
			await gate.promise;
			throw failure;
		});
		const { container, setGameFn, caughtFn } = await renderMenu({
			game: original,
			navigation: {
				captureLoadAdmissionFn: () => () => true,
				mainMenuFn,
				loadFn: async () => undefined,
				hardResetFn: async () => undefined,
			},
		});
		await openMenu(container);
		await act(async () => buttonByText(container, "Main Menu").click());
		expect(mainMenuFn).toHaveBeenCalledOnce();
		await act(async () => setGameFn(replacement));
		await act(async () => {
			gate.resolve();
			await mainMenuFn.mock.results[0]?.value.catch(() => undefined);
		});
		expect(container.textContent).not.toContain("Departed Game navigation failed");
		expect(caughtFn).not.toHaveBeenCalled();
		expect(originalFailStopFn).not.toHaveBeenCalled();
		expect(replacementFailStopFn).not.toHaveBeenCalled();
		expect(buttonByText(container, "Save").disabled).toBe(false);
	});
});
