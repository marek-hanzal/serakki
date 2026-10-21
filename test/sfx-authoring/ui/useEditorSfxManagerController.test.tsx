// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { installRendererNativeDragGuardFx } from "~/application-runtime/fx/installRendererNativeDragGuardFx";
import {
	dragFn,
	mountFn,
	observeFn,
	readFn,
	rowFn,
	slotFn,
} from "./EditorSfxAssignment.lifecycle.test/fixture";

vi.mock("~/sfx-authoring/ui/useEditorSfxManagerController", async (original) => {
	const actual =
		await original<typeof import("~/sfx-authoring/ui/useEditorSfxManagerController")>();
	return {
		useEditorSfxManagerController: () => observeFn(actual.useEditorSfxManagerController()),
	};
});
let fixture: Awaited<ReturnType<typeof mountFn>>;
beforeEach(async () => {
	fixture = await mountFn();
});
afterEach(async () => {
	await fixture.closeFn();
});

it("routes an admitted library drag to the exact slot without changing unrelated events", async () => {
	const removeDragGuardFn = Effect.runSync(
		installRendererNativeDragGuardFx({
			root: document.body,
		}),
	);
	const f = fixture;
	try {
		await dragFn(slotFn(f.host), "drop");
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
		expect((await dragFn(rowFn(f.host), "dragstart")).defaultPrevented).toBe(false);
		expect((await dragFn(slotFn(f.host), "dragover")).defaultPrevented).toBe(true);
		await dragFn(slotFn(f.host), "drop");
		await act(async () => {
			await f.drainFn();
			await vi.waitFor(() => expect(readFn().assignmentPending).toBe(false));
		});
		expect(f.replaceConfigFn).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				projectId: "visual-a",
				expectedRevision: 1,
				config: expect.objectContaining({
					sfx: {
						events: {
							"job:started": "unused-sfx",
							"item:spawned": "shared-sfx",
						},
					},
				}),
			}),
		);
	} finally {
		removeDragGuardFn();
	}
});
