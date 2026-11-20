// @vitest-environment jsdom
import { Cause, Effect } from "effect";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { createGame, createLiveGameFn, deferred, renderMenu } from "./GameMenu.test/fixture";

vi.mock("motion/react", async () => import("~test/primitive/support/motionReactMock"));

const fromPromiseFx = (run: () => Promise<void>) =>
	Effect.tryPromise({
		try: run,
		catch: (cause) => cause,
	});

describe("GameMenu", () => {
	it("quick-saves with the menu closed and blocks repeated shortcuts and load until saving settles", async () => {
		const gate = deferred();
		const manual = vi.fn(() => gate.promise);
		const { container, router } = await renderMenu({
			game: createGame(fromPromiseFx(manual)),
		});
		expect(container.querySelector('[data-ui="GameMenu"]')).toBeNull();
		const pressFn = (key: string) => {
			const event = new KeyboardEvent("keydown", {
				key,
				bubbles: true,
				cancelable: true,
			});
			window.dispatchEvent(event);
			return event;
		};
		await act(async () => {
			expect(pressFn("F5").defaultPrevented).toBe(true);
			pressFn("F5");
			pressFn("F9");
		});
		expect(manual).toHaveBeenCalledOnce();
		expect(router.state.location.pathname).toBe("/game/package:menu/board");
		expect(container.querySelector('[data-ui="GameMenu"]')).toBeNull();
		await act(async () => {
			gate.resolve();
			await gate.promise;
		});
	});

	it("fail-stops the exact Game and raises the original failure with interruption Cause at mounted quick-load", async () => {
		const cause = Cause.combine(Cause.fail("failed"), Cause.interrupt());
		const game = await createLiveGameFn(Effect.failCause(cause));
		const failStopFn = vi.spyOn(game, "failStopFn");
		const { container, router, caughtFn } = await renderMenu({
			game,
		});
		await act(async () =>
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "F9",
					cancelable: true,
				}),
			),
		);
		expect(failStopFn).toHaveBeenCalledExactlyOnceWith("presentation", cause);
		expect(caughtFn).toHaveBeenCalledOnce();
		expect(caughtFn.mock.calls[0][0]).toBe(cause);
		expect(container.querySelector('[data-ui="GameSaveNotice"]')).toBeNull();
		expect(router.state.location.pathname).toBe("/game/package:menu/board");
	});

	it("preserves a pure quick-load interruption as lifecycle without fail-stop or recoverable notice", async () => {
		const cause = Cause.interrupt();
		const game = await createLiveGameFn(Effect.failCause(cause));
		const failStopFn = vi.spyOn(game, "failStopFn");
		const { container, router, caughtFn } = await renderMenu({
			game,
		});
		await act(async () =>
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "F9",
					cancelable: true,
				}),
			),
		);
		expect(caughtFn).toHaveBeenCalledOnce();
		expect(caughtFn.mock.calls[0][0]).toBe(cause);
		expect(failStopFn).not.toHaveBeenCalled();
		expect(game.getFatalErrorFn()).toBeNull();
		expect(container.querySelector('[data-ui="GameSaveNotice"]')).toBeNull();
		expect(router.state.location.pathname).toBe("/game/package:menu/board");
	});

	it("does not navigate after an in-flight save lookup outlives its menu owner", async () => {
		const gate = deferred();
		const readSavesFn = vi.fn(async () => {
			await gate.promise;
			return [
				{
					slot: "manual" as const,
					savedAt: 1_700_000_000_000,
				},
			];
		});
		const { router, setMenuMounted } = await renderMenu({
			game: {
				...createGame(),
				listSavesFx: Effect.promise(readSavesFn),
			},
		});
		await act(async () => {
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "F9",
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		await vi.waitFor(() => expect(readSavesFn).toHaveBeenCalledOnce());
		await act(async () => setMenuMounted(false));
		await act(async () => {
			gate.resolve();
			await gate.promise;
		});
		expect(router.state.location.pathname).toBe("/game/package:menu/board");
		expect(router.state.location.search).toEqual({});
	});
});
