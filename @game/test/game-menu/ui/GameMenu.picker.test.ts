// @vitest-environment jsdom
import { Cause, Effect } from "effect";
import { act, createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import * as GameMenuDialogModule from "~/game-menu/ui/GameMenuDialog";
import type { Game } from "~/installed-game/type/Game";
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
	it("recovers a picker read failure and presents a rejected load without retiring its Game", async () => {
		let renderedGame: Game | undefined;
		const Dialog = GameMenuDialogModule.GameMenuDialog;
		vi.spyOn(GameMenuDialogModule, "GameMenuDialog").mockImplementation((props) => {
			renderedGame = props.game;
			return createElement(Dialog, props);
		});
		let reads = 0;
		const game = await createLiveGameFn(
			Effect.suspend(() =>
				++reads === 1
					? Effect.fail(new Error("Save storage unavailable"))
					: Effect.succeed([
							{
								slot: "manual" as const,
								savedAt: 1_700_000_000_000,
							},
						]),
			),
		);
		const rejection = new Error("Pinned save is corrupt");
		const loadFn = vi.fn(() => Promise.reject(Cause.fail(rejection)));
		const { container, caughtFn } = await renderMenu({
			game,
			navigation: {
				captureLoadAdmissionFn: () => () => true,
				mainMenuFn: async () => undefined,
				hardResetFn: async () => undefined,
				loadFn,
			},
		});
		await openMenu(container);
		const originalGame = renderedGame;
		expect(originalGame).toBeDefined();
		await act(async () => buttonByText(container, "Load").click());
		await act(async () => buttonByText(container, "Try again").click());
		await vi.waitFor(() =>
			expect(
				container.querySelector<HTMLButtonElement>('[data-action="load manual save"]')
					?.disabled,
			).toBe(false),
		);
		expect(reads).toBe(2);
		const picker = container.querySelector('[data-ui="GameSaveMenu"]');
		const manual = picker?.querySelector<HTMLButtonElement>('[data-action="load manual save"]');
		if (manual === null || manual === undefined) throw new Error("Missing Manual save.");
		await act(async () => manual.click());
		const status = picker?.querySelector('[data-ui="GameSaveStatus"]');
		await vi.waitFor(() => expect(status?.textContent).toContain(rejection.message));
		expect(status?.closest("[hidden]")).toBeNull();
		expect(container.querySelector('[data-ui="GameSaveMenu"]')).toBe(picker);
		expect(renderedGame).toBe(originalGame);
		expect(loadFn).toHaveBeenCalledExactlyOnceWith("manual");
		expect(caughtFn).not.toHaveBeenCalled();
		expect(game.getFatalErrorFn()).toBeNull();
		expect(game.getStatusFn().lifecycle).toBe("active");
		await act(async () => buttonByText(container, "Back to menu").click());
		expect(container.querySelector('[data-ui="GameSaveMenu"]')).toBeNull();
		const menuStatus = container.querySelector('[data-ui="GameMenuStatus"]');
		expect(menuStatus?.textContent).toContain(rejection.message);
		expect(menuStatus?.closest("[hidden]")).toBeNull();
	});

	it.each([
		[
			"failure with interruption",
			Cause.combine(Cause.fail("failed"), Cause.interrupt()),
			true,
		],
		[
			"pure interruption",
			Cause.interrupt(),
			false,
		],
	] as const)(
		"raises the original %s Cause in the mounted save picker with exact lifecycle handling",
		async (_name, cause, fatal) => {
			const game = await createLiveGameFn(Effect.failCause(cause));
			const failStopFn = vi.spyOn(game, "failStopFn");
			const { container, caughtFn } = await renderMenu({
				game,
			});
			await openMenu(container);
			await act(async () => buttonByText(container, "Load").click());
			expect(caughtFn).toHaveBeenCalledOnce();
			expect(caughtFn.mock.calls[0][0]).toBe(cause);
			expect(document.querySelector('[data-ui="GameSaveMenu"]')).toBeNull();
			if (fatal) {
				expect(failStopFn).toHaveBeenCalledExactlyOnceWith("presentation", cause);
			} else {
				expect(failStopFn).not.toHaveBeenCalled();
				expect(game.getFatalErrorFn()).toBeNull();
			}
		},
	);

	it.each([
		[
			"reopen",
			false,
		],
		[
			"close",
			true,
		],
		[
			"replace Game",
			true,
		],
	] as const)(
		"suppresses a stale save picker defect after %s (uninterruptible: %s)",
		async (retirement, uninterruptible) => {
			const gate = deferred();
			const cause = Cause.die(new Error("Stale picker lookup"));
			let reads = 0;
			let interrupted = false;
			const available = [
				{
					slot: "manual" as const,
					savedAt: 1_700_000_000_000,
				},
			];
			const game = await createLiveGameFn(
				Effect.suspend(() => {
					reads += 1;
					return reads === 1
						? Effect.promise(() => gate.promise).pipe(
								Effect.andThen(Effect.failCause(cause)),
								(effect) =>
									uninterruptible ? Effect.uninterruptible(effect) : effect,
								Effect.onInterrupt(() =>
									Effect.sync(() => {
										interrupted = true;
									}),
								),
							)
						: Effect.succeed(available);
				}),
			);
			const nextGame = await createLiveGameFn(Effect.succeed(available));
			const { container, caughtFn, setGameFn } = await renderMenu({
				game,
			});
			await openMenu(container);
			await act(async () => buttonByText(container, "Load").click());
			if (retirement === "replace Game") await act(async () => setGameFn(nextGame));
			else {
				await act(async () => buttonByText(container, "Back to menu").click());
				if (retirement === "reopen")
					await act(async () => buttonByText(container, "Load").click());
			}
			expect(interrupted).toBe(!uninterruptible);
			await act(async () => {
				gate.resolve();
				await gate.promise;
			});
			expect(interrupted).toBe(true);
			expect(caughtFn).not.toHaveBeenCalled();
			expect(game.getFatalErrorFn()).toBeNull();
			expect(nextGame.getFatalErrorFn()).toBeNull();
			const picker = document.querySelector('[data-ui="GameSaveMenu"]');
			if (retirement === "close") expect(picker).toBeNull();
			else expect(picker?.querySelector("button")?.disabled).toBe(false);
		},
	);

	it("returns to the paused menu, preserves save shortcuts and loads only an available exact card", async () => {
		const manualSaveFn = vi.fn();
		const game = {
			...createGame(),
			manualSaveFx: Effect.sync(manualSaveFn),
			listSavesFx: Effect.succeed([
				{
					slot: "manual" as const,
					savedAt: 1_700_000_000_000,
				},
				{
					slot: "5-min" as const,
					savedAt: null,
				},
			]),
		};
		const { container, router } = await renderMenu({
			game,
		});
		await openMenu(container);
		const trigger = buttonByText(container, "Load");
		await act(async () => trigger.click());
		await act(async () =>
			buttonByText(container, "Back to menu").dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
					cancelable: true,
				}),
			),
		);
		expect(document.querySelector('[data-ui="GameSaveMenu"]')).toBeNull();
		expect(container.querySelector('[data-phase="open"]')).not.toBeNull();
		expect(document.activeElement).toBe(trigger);
		await act(async () => trigger.click());
		const saveKey = new KeyboardEvent("keydown", {
			key: "F5",
			bubbles: true,
			cancelable: true,
		});
		await act(async () => document.activeElement?.dispatchEvent(saveKey));
		expect(saveKey.defaultPrevented).toBe(true);
		expect(manualSaveFn).toHaveBeenCalledOnce();
		await vi.waitFor(() => expect(trigger.disabled).toBe(false));
		await act(async () => trigger.click());
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="GameSaveMenu"]')).not.toBeNull(),
		);
		const manual = container.querySelector<HTMLButtonElement>(
			'[data-action="load manual save"]',
		);
		const current = container.querySelector<HTMLButtonElement>(
			'[data-action="load current save"]',
		);
		await vi.waitFor(() => expect(manual?.disabled).toBe(false));
		expect(current?.disabled).toBe(true);
		await act(async () => manual!.click());
		await vi.waitFor(() =>
			expect(router.state.location.pathname).toBe("/game/package%3Amenu/action/load"),
		);
		expect(router.state.location.search).toEqual({
			slot: "manual",
		});
	});
});
