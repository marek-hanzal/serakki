// @vitest-environment jsdom
import {
	blockedProject,
	clickRetainedFn,
	keyFn,
	mountCollectionsFn,
	readClickFn,
	readListFn,
} from "./YourGamesCollection.lifecycle.test/fixture";
import { act } from "react";
import { match } from "ts-pattern";
import { afterEach, expect, it, vi } from "vitest";
import {
	buttonByText,
	cleanupGameDirectorySelectorTests,
} from "./GameDirectorySelector.test/fixture";

afterEach(async () => {
	await cleanupGameDirectorySelectorTests();
	vi.restoreAllMocks();
});
const projectTools = [
	"refresh",
	"import",
	"dismiss",
	"open",
] as const;
it.each(projectTools)("retires Projects %s consent after a panel round trip", async (tool) => {
	const f = await mountCollectionsFn();
	await act(async () => keyFn("e"));
	const list = readListFn();
	const click = match(tool)
		.with("refresh", () => readClickFn("refresh projects"))
		.with("import", () => readClickFn("open project folder"))
		.with("dismiss", "open", () => undefined)
		.exhaustive();
	const reads = f.loadProjectsFn.mock.calls.length;
	await act(async () => keyFn("g"));
	await act(async () => keyFn("e"));
	if (click !== undefined) await clickRetainedFn(click);
	else
		await act(async () =>
			tool === "dismiss"
				? list.onDismissInvalidProjectFn?.(blockedProject.root)
				: list.onOpenProjectFolderFn?.(blockedProject.root),
		);
	expect(f.loadProjectsFn).toHaveBeenCalledTimes(reads);
	expect(f.importFn).not.toHaveBeenCalled();
	expect(f.dismissFn).not.toHaveBeenCalled();
	expect(f.openFn).not.toHaveBeenCalled();
	if (tool === "refresh") await clickRetainedFn(readClickFn("refresh projects"));
	else if (tool === "import") await clickRetainedFn(readClickFn("open project folder"));
	else
		await act(async () =>
			tool === "dismiss"
				? readListFn().onDismissInvalidProjectFn?.(blockedProject.root)
				: readListFn().onOpenProjectFolderFn?.(blockedProject.root),
		);
	await vi.waitFor(() => {
		if (tool === "refresh") expect(f.loadProjectsFn).toHaveBeenCalledTimes(reads + 1);
		if (tool === "import") expect(f.importFn).toHaveBeenCalledOnce();
		if (tool === "dismiss")
			expect(f.dismissFn).toHaveBeenCalledExactlyOnceWith(blockedProject.root);
		if (tool === "open") expect(f.openFn).toHaveBeenCalledExactlyOnceWith(blockedProject.root);
	});
});

it.each([
	"dismiss",
	"open",
] as const)("binds invalid-row %s to the exact canonical publication", async (tool) => {
	const f = await mountCollectionsFn();
	await act(async () => keyFn("e"));
	const old = readListFn();
	f.replaceProjectsFn([
		{
			...blockedProject,
			title: "Replacement blocked source",
		},
	]);
	await act(async () => buttonByText(f.container, "Refresh").click());
	await vi.waitFor(() => expect(f.container.textContent).toContain("Replacement blocked source"));
	await act(async () =>
		tool === "dismiss"
			? old.onDismissInvalidProjectFn?.(blockedProject.root)
			: old.onOpenProjectFolderFn?.(blockedProject.root),
	);
	expect(f.dismissFn).not.toHaveBeenCalled();
	expect(f.openFn).not.toHaveBeenCalled();
	await act(async () =>
		tool === "dismiss"
			? readListFn().onDismissInvalidProjectFn?.(blockedProject.root)
			: readListFn().onOpenProjectFolderFn?.(blockedProject.root),
	);
	await vi.waitFor(() =>
		expect(tool === "dismiss" ? f.dismissFn : f.openFn).toHaveBeenCalledExactlyOnceWith(
			blockedProject.root,
		),
	);
});

it("retires Game removal in the same stack as a panel switch and after returning", async () => {
	const f = await mountCollectionsFn();
	const old = readListFn();
	await act(async () => {
		keyFn("e");
		old.onRemoveGameDirectoryFn?.("package:stale");
	});
	expect(f.removeFx).not.toHaveBeenCalled();
	await act(async () => keyFn("g"));
	await act(async () => old.onRemoveGameDirectoryFn?.("package:stale"));
	expect(f.removeFx).not.toHaveBeenCalled();
	await act(async () => readListFn().onRemoveGameDirectoryFn?.("package:fresh"));
	await vi.waitFor(() => expect(f.removeFx).toHaveBeenCalledExactlyOnceWith("package:fresh"));
});

it("does not reopen a retired Game picker after switching away and back", async () => {
	const f = await mountCollectionsFn();
	const old = readClickFn("import game");
	await act(async () => keyFn("e"));
	await act(async () => keyFn("g"));
	await clickRetainedFn(old);
	expect(f.pickerFn).not.toHaveBeenCalled();
	await clickRetainedFn(readClickFn("import game"));
	await vi.waitFor(() => expect(f.pickerFn).toHaveBeenCalledOnce());
});
