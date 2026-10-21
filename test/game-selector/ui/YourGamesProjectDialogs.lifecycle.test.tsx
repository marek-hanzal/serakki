// @vitest-environment jsdom
import {
	createOpenFn,
	deleteOpenFn,
	mountDialogsFn,
	readCreateFn,
	readDeleteFn,
} from "./YourGamesProjectDialogs.lifecycle.test/fixture";
import { Effect } from "effect";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanupGameDirectorySelectorTests } from "./GameDirectorySelector.test/fixture";

afterEach(async () => {
	await cleanupGameDirectorySelectorTests();
	vi.restoreAllMocks();
});
const showProjectsFn = async (container: ParentNode) => {
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-ui="YourGamesPanelSwitch"]')?.click(),
	);
};

it("does not let old Create consent borrow a reopened dialog's request identity", async () => {
	const f = await mountDialogsFn();
	await showProjectsFn(f.container);
	await act(async () => createOpenFn(f.container));
	const old = readCreateFn();
	await act(async () => old.onCancelFn());
	await act(async () => createOpenFn(f.container));
	const current = readCreateFn();
	await act(async () => old.onCreateFn("stale-project"));
	expect(f.createFx).not.toHaveBeenCalled();
	await act(async () => {
		current.onCreateFn("fresh-project");
		current.onCreateFn("duplicate-project");
	});
	await vi.waitFor(() => expect(f.createFx).toHaveBeenCalledExactlyOnceWith("fresh-project"));
	await vi.waitFor(() =>
		expect(f.container.querySelector('[data-ui="EditorProjectCreateDialog"]')).toBeNull(),
	);
	await act(async () => current.onCreateFn("after-receipt"));
	expect(f.createFx).toHaveBeenCalledOnce();
});

it("does not let old Delete consent target another selected project", async () => {
	const f = await mountDialogsFn();
	await showProjectsFn(f.container);
	await act(async () => deleteOpenFn(f.container));
	const old = readDeleteFn();
	await act(async () => old.onCancelFn());
	await act(async () => deleteOpenFn(f.container, 1));
	const current = readDeleteFn();
	expect(current.project.projectId).toBe("project-two");
	await act(async () => old.onConfirmFn());
	expect(f.deleteFx).not.toHaveBeenCalled();
	await act(async () => {
		current.onConfirmFn();
		current.onConfirmFn();
	});
	await vi.waitFor(() => expect(f.deleteFx).toHaveBeenCalledExactlyOnceWith("project-two"));
	await vi.waitFor(() =>
		expect(f.container.querySelector('[data-ui="EditorProjectDeleteDialog"]')).toBeNull(),
	);
	await act(async () => current.onConfirmFn());
	expect(f.deleteFx).toHaveBeenCalledOnce();
});

it("keeps accepted Delete owned through pending Cancel, route retirement and catalog settlement", async () => {
	const f = await mountDialogsFn();
	const saving = Promise.withResolvers<void>();
	f.deleteFx.mockReturnValueOnce(Effect.promise(() => saving.promise));
	await showProjectsFn(f.container);
	await act(async () => deleteOpenFn(f.container));
	const accepted = readDeleteFn();
	try {
		await act(async () => {
			accepted.onConfirmFn();
			accepted.onCancelFn();
		});
		expect(f.container.querySelector('[data-ui="EditorProjectDeleteDialog"]')).not.toBeNull();
		await vi.waitFor(() => expect(f.deleteFx).toHaveBeenCalledOnce());
		await act(async () => {
			await f.router.navigate({
				to: "/desktop/main-menu",
			});
			accepted.onConfirmFn();
			accepted.onCancelFn();
		});
		await act(async () => saving.resolve());
		await act(async () => {
			await f.router.navigate({
				to: "/desktop/games",
			});
		});
		await showProjectsFn(f.container);
		expect(f.container.querySelector('[data-ui="EditorProjectDeleteDialog"]')).toBeNull();
		expect(f.deleteFx).toHaveBeenCalledExactlyOnceWith("project-one");
		await act(async () => deleteOpenFn(f.container, 1));
		await act(async () => readDeleteFn().onConfirmFn());
		await vi.waitFor(() => expect(f.deleteFx).toHaveBeenLastCalledWith("project-two"));
	} finally {
		await act(async () => saving.resolve());
	}
});
