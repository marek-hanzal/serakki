// @vitest-environment jsdom
import { act } from "react";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { mountMainMenuFn, saves } from "./MainMenu.test/mountMainMenuFn";

vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runFork: Effect.runFork,
	},
}));

it("rejects retained New Game consent after saved slot contents change", async () => {
	const f = await mountMainMenuFn();
	await f.armFn();
	const accepted = f.links.findLast((link) => link.newGame);
	if (!accepted) throw new Error("Missing confirmed New Game intent.");
	await f.renderFn({
		packageId: "alpha",
		saves: [
			{
				slot: "current",
				savedAt: 2,
			},
		],
	});
	expect(accepted.admitFn()).toBe(false);
});

it("rejects retained game admission after a new snapshot and after leaving then revisiting the menu", async () => {
	const f = await mountMainMenuFn();
	await f.armFn();
	const old = f.links.findLast((link) => link.newGame);
	if (!old) throw new Error("Missing confirmed link.");
	await f.renderFn({
		packageId: "beta",
		saves,
	});
	expect(old.admitFn()).toBe(false);
	await f.armFn();
	const current = f.links.findLast((link) => link.newGame);
	if (!current) throw new Error("Missing successor link.");
	await act(async () =>
		f.router.navigate({
			to: "/desktop/settings",
		}),
	);
	expect(current.admitFn()).toBe(false);
	await act(async () =>
		f.router.navigate({
			to: "/desktop/main-menu",
		}),
	);
	expect(current.admitFn()).toBe(false);
	expect(f.confirmedFn()).toBeNull();
});

it("cannot spend newly armed consent through a cancelled or expired confirmation's retained link", async () => {
	const f = await mountMainMenuFn();
	vi.useFakeTimers();
	try {
		await f.armFn();
		const old = f.links.findLast((link) => link.newGame);
		if (!old) throw new Error("Missing old confirmation.");
		const cancel = f.host.querySelector<HTMLButtonElement>('[data-action="cancel new game"]');
		if (!cancel) throw new Error("Missing Cancel.");
		await act(async () => cancel.click());
		await f.armFn();
		expect(old.admitFn()).toBe(false);
		const expiring = f.links.findLast((link) => link.newGame);
		if (!expiring) throw new Error("Missing expiring confirmation.");
		await act(async () => vi.advanceTimersByTimeAsync(4_999));
		expect(f.confirmedFn()).not.toBeNull();
		await act(async () => vi.advanceTimersByTimeAsync(1));
		expect(f.confirmedFn()).toBeNull();
		expect(expiring.admitFn()).toBe(false);
		await f.armFn();
		expect(expiring.admitFn()).toBe(false);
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
		expect(f.router.state.location.pathname).toBe("/desktop/enter-game/alpha");
		expect(f.router.state.location.search).toEqual({
			newGame: true,
		});
		expect(f.links.findLast((candidate) => candidate.newGame)?.admitFn()).toBe(false);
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
	const old = f.links.findLast((link) => link.newGame);
	if (!old) throw new Error("Missing confirmed link.");
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.router.navigate({
				to: "/desktop/settings",
			});
		});
		await vi.waitFor(() => expect(loadFn).toHaveBeenCalledOnce());
		expect(f.host.querySelector('[data-ui="MainMenu"]')).not.toBeNull();
		expect(old.admitFn()).toBe(false);
		expect(f.navigation).toHaveBeenCalledOnce();
	} finally {
		await act(async () => {
			gate.resolve();
			await departure;
		});
	}
	expect(f.host.querySelector('[data-ui="OtherPage"]')).not.toBeNull();
});
