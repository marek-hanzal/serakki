// @vitest-environment jsdom
import { act } from "react";
import { Effect, SubscriptionRef } from "effect";
import { expect, it, vi } from "vitest";
import * as MainMenuController from "~/launcher/ui/useMainMenuController";
import type { SerakkiBuildSchema } from "~/edition/schema/SerakkiBuildSchema";
import { mountMainMenuNavigationFn } from "./MainMenu.test/mountMainMenuNavigationFn";

const build = vi.hoisted<SerakkiBuildSchema.Type>(() => ({
	mode: "game",
}));
vi.mock("~/edition/constant/SerakkiBuild", () => ({
	SerakkiBuild: build,
}));

const mountMainMenuFn = async (beforeLoadFn?: () => Promise<void>) => {
	const useController = MainMenuController.useMainMenuController;
	const outputs: MainMenuController.useMainMenuController.Output[] = [];
	vi.spyOn(MainMenuController, "useMainMenuController").mockImplementation((props) => {
		const output = useController(props);
		outputs.push(output);
		return output;
	});
	const f = await mountMainMenuNavigationFn({
		beforeLoadFn,
	});
	return {
		...f,
		/** The New Game admission retained by the latest render that showed the confirmation. */
		confirmedAdmitFn: () => {
			const output = outputs.findLast((candidate) => candidate.confirmingNewGame);
			if (!output) throw new Error("Missing confirmed New Game intent.");
			return output.newGameFn;
		},
		armFn: async () => {
			const button = f.host.querySelector<HTMLButtonElement>(
				'[data-action="start new game"]',
			);
			if (!button) throw new Error("Missing New Game confirmation button.");
			await act(async () => button.click());
		},
		confirmedFn: () =>
			f.host.querySelector<HTMLAnchorElement>('[data-ui="MainMenuNewGameConfirmation"] a'),
	};
};

it("Mini has no My Games entry while keeping the other menu pages", async () => {
	build.mode = "mini";
	try {
		const f = await mountMainMenuFn();
		expect(f.host.querySelector('[data-action="open my games"]')).toBeNull();
		expect(f.host.querySelector('[data-action="open settings"]')).not.toBeNull();
	} finally {
		build.mode = "game";
	}
});

it("rejects retained New Game consent after saved slot contents change", async () => {
	const f = await mountMainMenuFn();
	await f.armFn();
	const accepted = f.confirmedAdmitFn();
	f.data.mockReturnValue({
		packageId: "alpha",
		saves: [
			{
				slot: "current",
				savedAt: 2,
			},
		],
	});
	await act(async () =>
		Effect.runPromise(
			SubscriptionRef.set(f.state, {
				...f.catalogState,
			}),
		),
	);
	expect(accepted()).toBe(false);
});

it("rejects retained game admission after a new snapshot and after leaving then revisiting the menu", async () => {
	const f = await mountMainMenuFn();
	await f.armFn();
	const old = f.confirmedAdmitFn();
	f.data.mockReturnValue({
		packageId: "beta",
		saves: [
			{
				slot: "current",
				savedAt: 1,
			},
		],
	});
	await act(async () =>
		Effect.runPromise(
			SubscriptionRef.set(f.state, {
				type: "ready",
				games: [
					{
						...f.catalogState.games[0]!,
						packageId: "beta",
					},
				],
			}),
		),
	);
	expect(old()).toBe(false);
	await f.armFn();
	const current = f.confirmedAdmitFn();
	await act(async () =>
		f.router.navigate({
			to: "/settings",
		}),
	);
	expect(current()).toBe(false);
	await act(async () =>
		f.router.navigate({
			to: "/main-menu",
		}),
	);
	expect(current()).toBe(false);
	expect(f.confirmedFn()).toBeNull();
});

it("cannot spend newly armed consent through a cancelled or expired confirmation's retained link", async () => {
	const f = await mountMainMenuFn();
	vi.useFakeTimers();
	try {
		await f.armFn();
		const old = f.confirmedAdmitFn();
		const cancel = f.host.querySelector<HTMLButtonElement>('[data-action="cancel new game"]');
		if (!cancel) throw new Error("Missing Cancel.");
		await act(async () => cancel.click());
		await f.armFn();
		expect(old()).toBe(false);
		const expiring = f.confirmedAdmitFn();
		await act(async () => vi.advanceTimersByTimeAsync(5_000));
		expect(f.confirmedFn()).toBeNull();
		expect(expiring()).toBe(false);
		await f.armFn();
		expect(expiring()).toBe(false);
		const current = f.confirmedFn();
		if (!current) throw new Error("Missing rearmed confirmation.");
		await act(async () => current.click());
		expect(f.navigation).toHaveBeenCalledOnce();
		expect(f.host.querySelector('[data-ui="AcceptedGame"]')).not.toBeNull();
	} finally {
		vi.useRealTimers();
	}
});

it("consumes one destructive intent before the real Link starts its loader and leaves settlement to Router", async () => {
	const gate = Promise.withResolvers<void>();
	const loadFn = vi.fn(() => gate.promise);
	const f = await mountMainMenuFn(loadFn);
	await f.armFn();
	const link = f.confirmedFn();
	if (!link) throw new Error("Missing confirmed link.");
	try {
		await act(async () => {
			link.click();
			link.click();
		});
		await vi.waitFor(() => expect(loadFn).toHaveBeenCalledOnce());
		expect(f.navigation).toHaveBeenCalledOnce();
		expect(f.router.state.location.pathname).toBe("/enter-game/alpha");
		expect(f.router.state.location.search).toEqual({
			newGame: true,
		});
		expect(f.confirmedAdmitFn()()).toBe(false);
	} finally {
		await act(async () => gate.resolve());
	}
	await vi.waitFor(() => expect(f.host.querySelector('[data-ui="AcceptedGame"]')).not.toBeNull());
});

it("cannot replace a pending sibling navigation while its old MainMenu is still mounted", async () => {
	const gate = Promise.withResolvers<void>();
	const loadFn = vi.fn(() => gate.promise);
	const f = await mountMainMenuFn(loadFn);
	await f.armFn();
	const old = f.confirmedAdmitFn();
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.router.navigate({
				to: "/settings",
			});
		});
		await vi.waitFor(() => expect(loadFn).toHaveBeenCalledOnce());
		expect(f.host.querySelector('[data-ui="MainMenu"]')).not.toBeNull();
		expect(old()).toBe(false);
		expect(f.navigation).toHaveBeenCalledOnce();
	} finally {
		await act(async () => {
			gate.resolve();
			await departure;
		});
	}
	expect(f.host.querySelector('[data-ui="OtherPage"]')).not.toBeNull();
});
