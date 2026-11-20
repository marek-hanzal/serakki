// @vitest-environment jsdom
import { mountFailureFn, replayClickFn } from "./GameLoadFailureAdmission.test/fixture";
import { Effect } from "effect";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import {
	clearSaveMock,
	createGame,
	createGameFxMock,
	packageId,
} from "./GameLoadRouteLifecycle.test/fixture";

it.each([
	false,
	true,
])(
	"blocks load-failure actions during pending departure and after leaving (save=%s)",
	async (saveFailure) => {
		const f = await mountFailureFn(saveFailure);
		const gate = Promise.withResolvers<void>();
		const route = f.router.routesById["/_app/_launcher/main-menu"];
		const previous = route.options.beforeLoad;
		const beforeLoadFn = vi.fn(() => gate.promise);
		route.options.beforeLoad = beforeLoadFn;
		let departure: Promise<void> | undefined;
		try {
			await act(async () => {
				departure = f.router.navigate({
					to: "/main-menu",
				});
			});
			await vi.waitFor(() => expect(beforeLoadFn).toHaveBeenCalledOnce());
			const navigating = vi.spyOn(f.router, "navigate");
			await act(async () => {
				f.container
					.querySelector<HTMLAnchorElement>(`[data-action="${f.action}"]`)
					?.click();
			});
			expect(navigating).not.toHaveBeenCalled();
			await replayClickFn(f.clickFn);
			expect(navigating).not.toHaveBeenCalled();
		} finally {
			route.options.beforeLoad = previous;
			await act(async () => {
				gate.resolve();
				await vi.advanceTimersByTimeAsync(2500);
			});
		}
		await act(async () => {
			await departure;
		});
		const navigating = vi.spyOn(f.router, "navigate");
		navigating.mockClear();
		await replayClickFn(f.clickFn);
		expect(navigating).not.toHaveBeenCalled();
		expect(f.router.state.location.pathname).toBe("/main-menu");
		expect(clearSaveMock).not.toHaveBeenCalled();
	},
);

it.each([
	false,
	true,
])(
	"retires a replaced package's Link and preserves exact recovery after confirmed New Game (save=%s)",
	async (saveFailure) => {
		const f = await mountFailureFn(saveFailure);
		const originalFailure = f.router.state.matches.at(-1)?.error;
		const originalBytes = new Uint8Array([
			1,
			2,
			3,
		]);
		const replacementBytes = new Uint8Array([
			4,
			5,
			6,
		]);
		const saves = new Map([
			[
				packageId,
				originalBytes,
			],
			[
				"replacement",
				replacementBytes,
			],
		]);
		clearSaveMock.mockImplementation(async (key) => {
			saves.delete(key.packageId);
		});
		const replacementGame = {
			...createGame({
				createdPackageId: "replacement",
			}),
			saveKey: {
				packageId: "replacement",
			},
		};
		createGameFxMock.mockReturnValue(Effect.succeed(replacementGame));
		await act(async () => {
			const departure = f.router.navigate({
				to: "/main-menu",
			});
			await vi.advanceTimersByTimeAsync(2500);
			await departure;
		});
		await act(async () => {
			const replacement = f.router.navigate({
				to: "/action/load-game/$packageId",
				params: {
					packageId: "replacement",
				},
				search: {
					newGame: true,
				},
			});
			await vi.advanceTimersByTimeAsync(0);
			await vi.advanceTimersByTimeAsync(2500);
			await replacement;
		});
		expect(f.router.state.matches.at(-1)?.error).toBe(originalFailure);
		expect(f.router.state.matches.at(-1)?.params).toMatchObject({
			packageId: "replacement",
		});
		expect(createGameFxMock).toHaveBeenCalledOnce();
		expect(clearSaveMock).not.toHaveBeenCalled();
		const navigating = vi.spyOn(f.router, "navigate");
		await replayClickFn(f.clickFn);
		expect(navigating).not.toHaveBeenCalled();
		await act(async () => {
			const control = f.container.querySelector<HTMLAnchorElement>(
				`[data-action="${f.action}"]`,
			);
			if (!control) throw new Error("Missing current exit action.");
			control.click();
			control.click();
		});
		expect(navigating).toHaveBeenCalledOnce();
		expect(navigating).toHaveBeenCalledWith(
			expect.objectContaining({
				to: saveFailure ? "/action/recover-game-save" : "/action/discard-failed-game",
				search: {
					packageId,
				},
				replace: true,
			}),
		);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(0);
			await vi.advanceTimersByTimeAsync(2500);
		});
		if (saveFailure)
			expect(clearSaveMock).toHaveBeenCalledExactlyOnceWith({
				packageId,
			});
		else expect(clearSaveMock).not.toHaveBeenCalled();
		expect(f.router.state.location.pathname).toBe("/main-menu");
		expect(saves.get(packageId)).toEqual(saveFailure ? undefined : originalBytes);
		expect(saves.get("replacement")).toEqual(replacementBytes);
		await act(async () => {
			const loading = f.router.navigate({
				to: "/action/load-game/$packageId",
				params: {
					packageId: "replacement",
				},
			});
			await vi.waitFor(() => expect(createGameFxMock).toHaveBeenCalledTimes(2));
			await vi.advanceTimersByTimeAsync(2500);
			await loading;
		});
		expect(f.router.state.location.pathname).toBe("/game/replacement/board");
		expect(
			f.rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			)?.game.directory,
		).toBe(replacementGame.directory);
		expect(saves.get(packageId)).toEqual(saveFailure ? undefined : originalBytes);
		expect(saves.get("replacement")).toEqual(replacementBytes);
	},
);
