// @vitest-environment jsdom
import { createFixtureFn } from "~test/item-authoring/ui/ItemListView.shortcuts.test/fixture";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
const readProjectFn = () => {
	const project = RendererAtomRegistry.get(StudioProjectAtom("view-a"));
	if (!project) throw Error("Missing project");
	return project;
};
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});
it.each([
	"Exit",
	"Refresh",
] as const)("admits only the first same-turn Shell intent (%s first)", async (first) => {
	fixture = await createFixtureFn({
		initialPath: "/studio/view-a/items/list",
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
