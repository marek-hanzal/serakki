// @vitest-environment jsdom
import { createFixtureFn } from "~test/item-authoring/ui/ItemListView.shortcuts.test/fixture";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
const readProjectFn = () => {
	const project = RendererAtomRegistry.get(EditorProjectAtom("view-a"));
	if (!project) throw Error("Missing project");
	return project;
};
const shortcuts = vi.hoisted(() => new Map<string, (event: { repeat: boolean }) => void>());
vi.mock("@tanstack/react-hotkeys", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-hotkeys")>()),
	useHotkeys: (
		bindings: ReadonlyArray<{
			hotkey: unknown;
			callback: (event: { repeat: boolean }) => void;
		}>,
	) => {
		for (const binding of bindings)
			if (typeof binding.hotkey === "string") shortcuts.set(binding.hotkey, binding.callback);
	},
}));
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	shortcuts.clear();
});
it.each(
	(
		[
			"cancel",
			"discard",
			"save",
		] as const
	).flatMap((decision) =>
		(
			[
				"Exit",
				"Refresh",
			] as const
		).map((command) => ({
			decision,
			command,
		})),
	),
)(
	"settles the real workspace leave decision through $command ($decision)",
	async ({ decision, command }) => {
		fixture = await createFixtureFn({
			initialPath: "/desktop/studio/view-a/editor/items/list",
		});
		const f = fixture;
		const owner = RendererRuntime.runSync(EditorUnsavedChanges);
		let dirty = true;
		const discardFn = vi.fn(() => {
			dirty = false;
		});
		const saveFn = vi.fn(async () => {
			dirty = false;
			return true;
		});
		const unregisterFn = owner.registerFn("draft", {
			isDirtyFn: () => dirty,
			isValidFn: () => true,
			ownsRouteFn: () => false,
			discardFn,
			saveFn,
		});
		f.refreshProjectFn.mockImplementation(async () => ({
			type: "success",
			value: serializeProjectFn({
				...readProjectFn(),
				title: readProjectFn().config.meta.title,
			}),
		}));
		f.leaveFn.mockImplementation(async () => {
			await f.router.navigate({
				href: "/outside",
			});
			return undefined;
		});
		const shortcutFn = shortcuts.get("Mod+Shift+P");
		if (!shortcutFn) throw Error("Missing workspace shortcut");
		try {
			await act(async () =>
				shortcutFn({
					repeat: false,
				}),
			);
			await vi.waitFor(() => expect(owner.getSnapshotFn().promptOpen).toBe(true));
			await act(async () => {
				if (command === "Exit") f.exitFn();
				else f.refreshFn();
			});
			await act(async () => {
				await owner.decideFn(decision);
			});
			if (command === "Refresh") {
				await vi.waitFor(() => expect(f.refreshProjectFn).toHaveBeenCalledOnce());
				await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
				expect(f.router.state.location.pathname).toBe(
					"/desktop/studio/view-a/editor/items/list",
				);
				expect(f.leaveFn).not.toHaveBeenCalled();
				expect(discardFn).toHaveBeenCalledOnce();
				expect(saveFn).not.toHaveBeenCalled();
			} else if (decision === "cancel") {
				await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
				expect(f.router.state.location.pathname).toBe(
					"/desktop/studio/view-a/editor/items/list",
				);
				expect(dirty).toBe(true);
				expect(f.leaveFn).not.toHaveBeenCalled();
				expect(discardFn).not.toHaveBeenCalled();
				expect(saveFn).not.toHaveBeenCalled();
			} else {
				await vi.waitFor(() => expect(f.router.state.location.pathname).toBe("/outside"));
				expect(f.leaveFn).toHaveBeenCalledOnce();
				expect(decision === "discard" ? discardFn : saveFn).toHaveBeenCalledOnce();
			}
		} finally {
			await act(async () => owner.decideFn("cancel"));
			unregisterFn();
		}
	},
);
it.each([
	"Exit",
	"Refresh",
] as const)("admits only the first same-turn Shell intent (%s first)", async (first) => {
	fixture = await createFixtureFn({
		initialPath: "/desktop/studio/view-a/editor/items/list",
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
	f.refreshProjectFn.mockImplementation(async () => ({
		type: "success",
		value: serializeProjectFn({
			...readProjectFn(),
			title: readProjectFn().config.meta.title,
		}),
	}));
	try {
		await act(async () => {
			if (first === "Exit") {
				f.exitFn();
				f.refreshFn();
			} else {
				f.refreshFn();
				f.exitFn();
			}
		});
	} finally {
		await act(async () => gate.resolve());
	}
	await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
	if (first === "Exit") {
		expect(f.leaveFn).toHaveBeenCalledOnce();
		expect(f.refreshProjectFn).not.toHaveBeenCalled();
	} else {
		expect(f.refreshProjectFn).toHaveBeenCalledOnce();
		expect(f.leaveFn).not.toHaveBeenCalled();
	}
});
