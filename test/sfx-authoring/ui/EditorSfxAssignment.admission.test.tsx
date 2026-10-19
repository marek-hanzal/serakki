// @vitest-environment jsdom

import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import {
	mountFn,
	observeFn,
	readFn,
	selectionFn,
} from "./EditorSfxAssignment.lifecycle.test/fixture";
import type { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";

vi.mock("~/sfx-authoring/ui/useEditorSfxManagerController", async (original) => {
	const actual =
		await original<typeof import("~/sfx-authoring/ui/useEditorSfxManagerController")>();
	return {
		useEditorSfxManagerController: () => observeFn(actual.useEditorSfxManagerController()),
	};
});
let fixture: Awaited<ReturnType<typeof mountFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});
it("does not admit assignment or optimization in the tick an import starts", async () => {
	const gate = Promise.withResolvers<void>();
	fixture = await mountFn({
		importGateFn: () => gate.promise,
	});
	const f = fixture;
	const old = readFn();
	const input = f.host.querySelector<HTMLInputElement>('input[type="file"]');
	if (!input) throw Error("Missing file input.");
	try {
		await act(async () => {
			old.openFilesImportFn();
			old.onFilesChangeFn(selectionFn(input));
			old.assignResourceFn("job:started", "unused-sfx");
			old.onOptimizeFn();
		});
		await vi.waitFor(() => expect(f.importResourcesFn).toHaveBeenCalledOnce());
		expect(f.readProjectFn).not.toHaveBeenCalled();
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
		expect(f.optimizeResourcesFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => gate.resolve());
	}
});

it("blocks import and optimization in the tick an assignment starts", async () => {
	fixture = await mountFn();
	const f = fixture;
	const old = readFn();
	const commitFn = f.replaceConfigFn.getMockImplementation();
	if (!commitFn) throw Error("Missing commit.");
	const gate = Promise.withResolvers<void>();
	f.replaceConfigFn.mockImplementationOnce(async (request: saveProjectConfigFx.Props) => {
		await gate.promise;
		return commitFn(request);
	});
	const input = f.host.querySelector<HTMLInputElement>('input[type="file"]');
	if (!input) throw Error("Missing picker.");
	try {
		await act(async () => {
			old.assignResourceFn("job:started", "unused-sfx");
			old.openFilesImportFn();
			old.onFilesChangeFn(selectionFn(input));
			old.onOptimizeFn();
		});
		await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledOnce());
		expect(f.importResourcesFn).not.toHaveBeenCalled();
		expect(f.optimizeResourcesFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await f.drainFn();
		});
	}
});

it("blocks old assignment and drag callbacks in the tick optimization starts and after settlement", async () => {
	const gate = Promise.withResolvers<void>();
	fixture = await mountFn({
		optimizeGateFn: () => gate.promise,
	});
	const f = fixture;
	const old = readFn();
	try {
		await act(async () => {
			old.onOptimizeFn();
			old.assignResourceFn("job:started", "unused-sfx");
			old.setDraggedResourceUidFn("unused-sfx");
		});
		await vi.waitFor(() => expect(f.optimizeResourcesFn).toHaveBeenCalledOnce());
		expect(f.readProjectFn).not.toHaveBeenCalled();
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
		expect(readFn().draggedResourceUid).toBeUndefined();
	} finally {
		await act(async () => gate.resolve());
	}
	await act(async () => {
		await vi.waitFor(() => expect(readFn().optimizePending).toBe(false));
	});
	await act(async () => old.assignResourceFn("job:started", "unused-sfx"));
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
	await act(async () => readFn().assignResourceFn("job:started", "unused-sfx"));
	await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledOnce());
	await act(async () => f.drainFn());
});
