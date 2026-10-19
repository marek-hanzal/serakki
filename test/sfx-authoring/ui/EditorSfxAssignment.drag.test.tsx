// @vitest-environment jsdom

import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import {
	mountFn,
	observeFn,
	readFn,
	dragFn,
	rowFn,
	slotFn,
	projectFn,
} from "./EditorSfxAssignment.lifecycle.test/fixture";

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

it("retires a hovered slot with the drag instead of restoring it when the same resource is dragged again", async () => {
	fixture = await mountFn();
	const f = fixture;
	await dragFn(rowFn(f.host), "dragstart");
	await dragFn(slotFn(f.host), "dragover");
	expect(slotFn(f.host).getAttribute("data-ui-drop-target")).toBe("true");
	await dragFn(rowFn(f.host), "dragend");
	expect(slotFn(f.host).getAttribute("data-ui-drop-target")).toBe("false");
	await dragFn(rowFn(f.host), "dragstart");
	expect(slotFn(f.host).getAttribute("data-ui-drop-target")).toBe("false");
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
});

it("does not turn a retiring project drag into a successor project assignment", async () => {
	fixture = await mountFn();
	const f = fixture;
	await dragFn(rowFn(f.host), "dragstart");
	await f.navigateFn("/desktop/studio/visual-b/sfx");
	await dragFn(slotFn(f.host), "drop");
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
});

it("consumes one native drop once and rejects a later drop after dragend", async () => {
	fixture = await mountFn();
	const f = fixture;
	await dragFn(rowFn(f.host), "dragstart");
	const slot = slotFn(f.host);
	await act(async () => {
		slot.dispatchEvent(
			new Event("drop", {
				bubbles: true,
				cancelable: true,
			}),
		);
		slot.dispatchEvent(
			new Event("drop", {
				bubbles: true,
				cancelable: true,
			}),
		);
	});
	await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledOnce());
	await act(async () => {
		await f.drainFn();
		await vi.waitFor(() => expect(readFn().assignmentPending).toBe(false));
	});
	await dragFn(rowFn(f.host, "shared-sfx"), "dragstart");
	await dragFn(rowFn(f.host, "shared-sfx"), "dragend");
	await dragFn(slotFn(f.host), "drop");
	expect(f.replaceConfigFn).toHaveBeenCalledOnce();
});

it("retires the drag during Refresh and ignores old dragend after a fresh drag starts", async () => {
	fixture = await mountFn();
	const f = fixture;
	const old = readFn();
	await dragFn(rowFn(f.host), "dragstart");
	const gate = Promise.withResolvers<void>();
	f.awaitIdleFn.mockImplementation(async () => {
		await gate.promise;
		return {
			type: "success",
			value: undefined,
		};
	});
	try {
		await act(async () => f.refreshFn());
		await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
		expect(readFn().draggedResourceUid).toBeUndefined();
	} finally {
		await act(async () => gate.resolve());
	}
	await act(async () => {
		await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
	});
	await dragFn(slotFn(f.host), "drop");
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
	await dragFn(rowFn(f.host), "dragstart");
	await act(async () => old.setDraggedResourceUidFn(undefined));
	expect(readFn().draggedResourceUid).toBe("unused-sfx");
	await dragFn(slotFn(f.host), "drop");
	await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledOnce());
	await act(async () => f.drainFn());
	expect(projectFn().config.sfx?.events["job:started"]).toBe("unused-sfx");
});
