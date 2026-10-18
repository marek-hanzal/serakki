// @vitest-environment jsdom

import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { createFixtureFn } from "./ItemListView.shortcuts.test/fixture";

const shortcuts = vi.hoisted(() => new Map<string, (event: KeyboardEvent) => void>());
vi.mock("@tanstack/react-hotkeys", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-hotkeys")>()),
	useHotkeys: (
		bindings: ReadonlyArray<{
			readonly hotkey:
				| string
				| {
						readonly key: string;
				  };
			readonly callback: (event: KeyboardEvent) => void;
		}>,
	) => {
		for (const binding of bindings)
			if (typeof binding.hotkey !== "string")
				shortcuts.set(binding.hotkey.key, binding.callback);
	},
}));
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	shortcuts.clear();
});
const path = "/desktop/studio/view-a/editor/items/list?query=water";
const shortcutFn = (key = "w") => {
	const callbackFn = shortcuts.get(key);
	if (callbackFn === undefined) throw new Error(`Missing ${key}.`);
	return () =>
		callbackFn(
			new KeyboardEvent("keydown", {
				key,
				cancelable: true,
			}),
		);
};

it("retires A/W after project A to B to A and leaving/reopening the list", async () => {
	fixture = await createFixtureFn();
	const f = fixture;
	for (const target of [
		path.replace("view-a", "view-b"),
		"/outside",
	]) {
		const oldAFn = shortcutFn("a");
		const oldWFn = shortcutFn();
		await f.navigateFn(target);
		await f.navigateFn(path);
		const commit = vi.spyOn(f.router, "commitLocation");
		commit.mockClear();
		await act(async () => {
			oldAFn();
			oldWFn();
		});
		expect(commit).not.toHaveBeenCalled();
	}
	await act(async () => shortcutFn()());
	expect(f.router.state.location.search).toEqual({
		query: "water",
		view: "with-note",
	});
	await act(async () => shortcutFn("a")());
	expect(f.router.state.location.search).toEqual({
		query: "water",
	});
});

it.each([
	{
		key: "a",
		command: "Exit",
	},
	{
		key: "w",
		command: "Exit",
	},
	{
		key: "a",
		command: "Refresh",
	},
	{
		key: "w",
		command: "Refresh",
	},
])(
	"rejects $key and pointer filtering in the same tick as $command while its owner settles",
	async ({ key, command }) => {
		fixture = await createFixtureFn({
			initialPath: key === "a" ? `${path}&view=with-note` : path,
		});
		const f = fixture;
		const gate = Promise.withResolvers<void>();
		f.awaitIdleFn.mockImplementation(async () => {
			await gate.promise;
			return {
				type: "success",
				value: undefined,
			};
		});
		const retainedFn = shortcutFn(key);
		const button = f.viewButtonFn(key === "a" ? "name" : "with-note");
		const commit = vi.spyOn(f.router, "commitLocation");
		try {
			await act(async () => {
				if (command === "Exit") f.exitFn();
				else f.refreshFn();
				retainedFn();
				button.click();
			});
			await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
			expect(commit).not.toHaveBeenCalled();
			expect(f.isPendingFn()).toBe(true);
			expect(f.viewButtonFn("name").disabled).toBe(true);
			expect(f.viewButtonFn("with-note").disabled).toBe(true);
		} finally {
			await act(async () => gate.resolve());
		}
		await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
		expect(f.admission.isNavigationBlockedFn()).toBe(false);
		if (command === "Exit") expect(f.leaveFn).toHaveBeenCalledOnce();
		else expect(f.refreshProjectFn).toHaveBeenCalledOnce();
		await act(async () => retainedFn());
		expect(commit).not.toHaveBeenCalled();
		await act(async () => shortcutFn(key)());
		expect(f.router.state.location.search).toEqual(
			key === "a"
				? {
						query: "water",
					}
				: {
						query: "water",
						view: "with-note",
					},
		);
	},
);

it("rejects the old project's filters while replacement is waiting and admits its successor", async () => {
	const gate = Promise.withResolvers<void>();
	const loaderFn = vi.fn((id: string) => (id === "view-b" ? gate.promise : undefined));
	fixture = await createFixtureFn({
		projectLoaderFn: loaderFn,
	});
	const f = fixture;
	const retainedFn = shortcutFn();
	let pending: Promise<void> | undefined;
	try {
		await act(async () => {
			pending = f.router.navigate({
				href: path.replace("view-a", "view-b").replace("water", "successor"),
			});
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(loaderFn).toHaveBeenCalledWith("view-b"));
		const commit = vi.spyOn(f.router, "commitLocation");
		await act(async () => retainedFn());
		expect(commit).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await pending;
		});
	}
	await act(async () => shortcutFn()());
	expect(f.router.state.location.pathname).toBe("/desktop/studio/view-b/editor/items/list");
	expect(f.router.state.location.search).toEqual({
		query: "successor",
		view: "with-note",
	});
});

it("rejects A/W during pending departure and after unmount", async () => {
	const gate = Promise.withResolvers<void>();
	const loaderFn = vi.fn(() => gate.promise);
	fixture = await createFixtureFn({
		outsideLoaderFn: loaderFn,
	});
	const f = fixture;
	const oldAFn = shortcutFn("a");
	const oldWFn = shortcutFn();
	let pending: Promise<void> | undefined;
	try {
		await act(async () => {
			pending = f.router.navigate({
				href: "/outside",
			});
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
		const commit = vi.spyOn(f.router, "commitLocation");
		await act(async () => {
			oldAFn();
			oldWFn();
		});
		expect(commit).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await pending;
		});
	}
	const commit = vi.spyOn(f.router, "commitLocation");
	commit.mockClear();
	await act(async () => {
		oldAFn();
		oldWFn();
	});
	expect(commit).not.toHaveBeenCalled();
	expect(f.router.state.location.pathname).toBe("/outside");
});

it("keeps the current accepted query and replace history through A/W and pointer filtering", async () => {
	fixture = await createFixtureFn();
	const f = fixture;
	const retainedFn = shortcutFn();
	await f.navigateFn(path.replace("water", "current"));
	const length = f.router.history.length;
	await act(async () => retainedFn());
	expect(f.router.state.location.search).toEqual({
		query: "current",
		view: "with-note",
	});
	await act(async () => f.viewButtonFn("name").click());
	expect(f.router.state.location.search).toEqual({
		query: "current",
	});
	expect(f.router.history.length).toBe(length);
});

it("allows A to supersede a waiting same-project W without late loader rollback", async () => {
	const gate = Promise.withResolvers<void>();
	const loaderFn = vi.fn((view?: string) => (view === "with-note" ? gate.promise : undefined));
	fixture = await createFixtureFn({
		filterLoaderFn: loaderFn,
	});
	const f = fixture;
	try {
		await act(async () => shortcutFn()());
		await vi.waitFor(() => expect(loaderFn).toHaveBeenCalledWith("with-note"));
		await act(async () => shortcutFn("a")());
		expect(f.router.state.location.search).toEqual({
			query: "water",
		});
	} finally {
		await act(async () => gate.resolve());
	}
	await vi.waitFor(() => expect(f.router.state.isLoading).toBe(false));
	expect(f.router.state.location.search).toEqual({
		query: "water",
	});
});

it("does not replay an accepted filter after a newer project navigation releases its async blocker", async () => {
	fixture = await createFixtureFn();
	const f = fixture;
	const gate = Promise.withResolvers<void>();
	const blockerFn = vi.fn(
		async ({
			nextLocation,
		}: {
			readonly nextLocation: {
				readonly search: string;
			};
		}) => {
			if (nextLocation.search.includes("with-note")) await gate.promise;
			return false;
		},
	);
	const stopFn = f.router.history.block({
		enableBeforeUnload: false,
		blockerFn,
	});
	try {
		await act(async () => shortcutFn()());
		await vi.waitFor(() => expect(blockerFn).toHaveBeenCalled());
		await f.navigateFn(path.replace("view-a", "view-b").replace("water", "successor"));
	} finally {
		await act(async () => gate.resolve());
		stopFn();
	}
	await vi.waitFor(() => expect(f.router.state.isLoading).toBe(false));
	expect(f.router.state.location.pathname).toBe("/desktop/studio/view-b/editor/items/list");
	expect(f.router.state.location.search).toEqual({
		query: "successor",
	});
});

it("retires a queued W when A keeps the same accepted URL", async () => {
	fixture = await createFixtureFn();
	const f = fixture;
	const gate = Promise.withResolvers<void>();
	const blockerFn = vi.fn(
		async ({
			nextLocation,
		}: {
			readonly nextLocation: {
				readonly search: string;
			};
		}) => {
			if (nextLocation.search.includes("with-note")) await gate.promise;
			return false;
		},
	);
	const stopFn = f.router.history.block({
		enableBeforeUnload: false,
		blockerFn,
	});
	try {
		await act(async () => shortcutFn()());
		await vi.waitFor(() => expect(blockerFn).toHaveBeenCalled());
		await act(async () => shortcutFn("a")());
	} finally {
		await act(async () => gate.resolve());
		stopFn();
	}
	await vi.waitFor(() => expect(f.router.state.isLoading).toBe(false));
	expect(f.router.state.location.search).toEqual({
		query: "water",
	});
});

it.each([
	"Exit",
	"Refresh",
])(
	"retires queued W before same-tick %s and keeps the Shell command's settlement",
	async (command) => {
		fixture = await createFixtureFn();
		const f = fixture;
		const filterGate = Promise.withResolvers<void>();
		const commandGate = Promise.withResolvers<void>();
		f.awaitIdleFn.mockImplementation(async () => {
			await commandGate.promise;
			return {
				type: "success",
				value: undefined,
			};
		});
		const blockerFn = vi.fn(async () => {
			await filterGate.promise;
			return false;
		});
		const stopFn = f.router.history.block({
			enableBeforeUnload: false,
			blockerFn,
		});
		try {
			await act(async () => shortcutFn()());
			await vi.waitFor(() => expect(blockerFn).toHaveBeenCalled());
			await act(async () => {
				if (command === "Exit") f.exitFn();
				else f.refreshFn();
				filterGate.resolve();
			});
			await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
			expect(f.router.state.location.search).toEqual({
				query: "water",
			});
			expect(f.isPendingFn()).toBe(true);
		} finally {
			await act(async () => {
				filterGate.resolve();
				commandGate.resolve();
			});
			stopFn();
		}
		await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
		expect(f.admission.isNavigationBlockedFn()).toBe(false);
		if (command === "Exit") expect(f.leaveFn).toHaveBeenCalledOnce();
		else expect(f.refreshProjectFn).toHaveBeenCalledOnce();
	},
);
