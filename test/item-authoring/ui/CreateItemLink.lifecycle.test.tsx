// @vitest-environment jsdom

import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { createFixtureFn } from "./CreateItemLink.test/fixture";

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
const pathFn = (key: string) =>
	`/desktop/studio/create-a/${key === "n" ? "editor/items/list" : "artwork/art-a/detail/overview"}`;
const shortcutFn = (key: string) => {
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

it.each([
	"n",
	"c",
])("retires %s after project A to B to A and leaving/reopening its source", async (key) => {
	const path = pathFn(key);
	fixture = await createFixtureFn({
		initialPath: path,
	});
	const f = fixture;
	for (const target of [
		path.replace("create-a", "create-b"),
		"/outside",
	]) {
		const retainedFn = shortcutFn(key);
		await f.navigateFn(target);
		await f.navigateFn(path);
		const navigate = vi.spyOn(f.router, "navigate");
		navigate.mockClear();
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
	}
	await act(async () => shortcutFn(key)());
	expect(f.router.state.location.pathname).toMatch(
		/\/create-a\/editor\/items\/[^/]+\/form\/identity$/,
	);
});

it("retires C after Artwork identity or title replacement without redirecting the old seed", async () => {
	const path = pathFn("c");
	fixture = await createFixtureFn({
		initialPath: path,
	});
	const f = fixture;
	const oldResourceFn = shortcutFn("c");
	await f.navigateFn(path.replace("art-a", "art-b"));
	await f.navigateFn(path);
	const oldTitleFn = shortcutFn("c");
	await f.renameArtworkFn();
	const navigate = vi.spyOn(f.router, "navigate");
	await act(async () => {
		oldResourceFn();
		oldTitleFn();
	});
	expect(navigate).not.toHaveBeenCalled();
	await act(async () => shortcutFn("c")());
	expect(f.router.state.location.search).toEqual({
		create: true,
		defaultTitle: "Renamed art",
		resourceUid: "art-a",
	});
});

it.each([
	{
		key: "n",
		command: "Exit",
	},
	{
		key: "c",
		command: "Exit",
	},
	{
		key: "n",
		command: "Refresh",
	},
	{
		key: "c",
		command: "Refresh",
	},
])(
	"rejects $key and pointer creation in the same tick as $command and preserves settlement",
	async ({ key, command }) => {
		const path = pathFn(key);
		fixture = await createFixtureFn({
			initialPath: path,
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
		const link = f.host.querySelector<HTMLAnchorElement>(
			`[data-ui="${key === "n" ? "EditorNewItemMenu" : "EditorArtworkCreateItem"}"]`,
		);
		if (link === null) throw new Error("Missing creation link.");
		const navigate = vi.spyOn(f.router, "navigate");
		try {
			await act(async () => {
				if (command === "Exit") f.exitFn();
				else f.refreshFn();
				retainedFn();
				link.click();
			});
			await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
			expect(navigate).not.toHaveBeenCalled();
			expect(f.isPendingFn()).toBe(true);
		} finally {
			await act(async () => gate.resolve());
		}
		await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
		expect(f.admission.isNavigationBlockedFn()).toBe(false);
		if (command === "Exit") expect(f.leaveFn).toHaveBeenCalledOnce();
		else expect(f.refreshProjectFn).toHaveBeenCalledOnce();
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
		await act(async () => shortcutFn(key)());
		expect(f.router.state.location.pathname).toMatch(/\/editor\/items\/[^/]+\/form\/identity$/);
	},
);

it.each([
	{
		key: "n",
		replacement: "project",
	},
	{
		key: "c",
		replacement: "project",
	},
	{
		key: "c",
		replacement: "resource",
	},
])(
	"rejects $key while a $replacement replacement is waiting before React commits",
	async ({ key, replacement }) => {
		const gate = Promise.withResolvers<void>();
		const path = pathFn(key);
		const target =
			replacement === "project"
				? path.replace("create-a", "create-b")
				: path.replace("art-a", "art-b");
		let waiting = false;
		const loaderFn = vi.fn(() => (waiting ? gate.promise : undefined));
		fixture = await createFixtureFn({
			initialPath: path,
			sourceLoaderFn: loaderFn,
		});
		const f = fixture;
		const retainedFn = shortcutFn(key);
		waiting = true;
		loaderFn.mockClear();
		let pending: Promise<void> | undefined;
		try {
			await act(async () => {
				pending = f.router.navigate({
					href: target,
				});
				await Promise.resolve();
			});
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
			const navigate = vi.spyOn(f.router, "navigate");
			await act(async () => retainedFn());
			expect(navigate).not.toHaveBeenCalled();
		} finally {
			await act(async () => {
				gate.resolve();
				await pending;
			});
		}
		await act(async () => shortcutFn(key)());
		expect(f.router.state.location.pathname).toContain(
			replacement === "project" ? "/create-b/editor/items/" : "/create-a/editor/items/",
		);
		if (replacement === "resource")
			expect(f.router.state.location.search).toMatchObject({
				defaultTitle: "art-b",
				resourceUid: "art-b",
			});
	},
);

it.each([
	"n",
	"c",
])("rejects %s during pending departure and after unmount", async (key) => {
	const gate = Promise.withResolvers<void>();
	const loaderFn = vi.fn(() => gate.promise);
	fixture = await createFixtureFn({
		initialPath: pathFn(key),
		outsideLoaderFn: loaderFn,
	});
	const f = fixture;
	const retainedFn = shortcutFn(key);
	let pending: Promise<void> | undefined;
	try {
		await act(async () => {
			pending = f.router.navigate({
				href: "/outside",
			});
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
		const navigate = vi.spyOn(f.router, "navigate");
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await pending;
		});
	}
	const navigate = vi.spyOn(f.router, "navigate");
	navigate.mockClear();
	await act(async () => retainedFn());
	expect(navigate).not.toHaveBeenCalled();
	expect(f.router.state.location.pathname).toBe("/outside");
});

it.each([
	"n",
	"c",
])(
	"settles one accepted %s creation without replaying its waiting form navigation",
	async (key) => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn(() => gate.promise);
		fixture = await createFixtureFn({
			initialPath: pathFn(key),
			formLoaderFn: loaderFn,
		});
		const f = fixture;
		const retainedFn = shortcutFn(key);
		try {
			await act(async () => retainedFn());
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalledOnce());
			const acceptedHref = f.router.state.location.href;
			const navigate = vi.spyOn(f.router, "navigate");
			await act(async () => retainedFn());
			expect(navigate).not.toHaveBeenCalled();
			expect(f.router.state.location.href).toBe(acceptedHref);
		} finally {
			await act(async () => gate.resolve());
		}
		await vi.waitFor(() => expect(f.router.state.isLoading).toBe(false));
		expect(loaderFn).toHaveBeenCalledOnce();
		expect(f.router.state.location.search).toEqual(
			key === "n"
				? {
						create: true,
					}
				: {
						create: true,
						defaultTitle: "art-a",
						resourceUid: "art-a",
					},
		);
	},
);
