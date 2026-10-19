import { act } from "react";
import { vi } from "vitest";
import { Effect } from "effect";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readProjectDescriptorFn } from "~/project-authoring/fn/readProjectDescriptorFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import type { useEditorSfxManagerController } from "~/sfx-authoring/ui/useEditorSfxManagerController";
import { createFixtureFn } from "~test/resource-authoring/ui/EditorVisualCatalog.shortcuts.test/fixture";

let current: useEditorSfxManagerController.Output | undefined;
export const observeFn = (value: useEditorSfxManagerController.Output) => {
	current = value;
	return value;
};
export const readFn = () => {
	if (!current) throw new Error("Missing SFX controller.");
	return current;
};
export const projectFn = (id = "visual-a") => {
	const project = RendererAtomRegistry.get(EditorProjectAtom(id));
	if (!project) throw new Error("Missing canonical project.");
	return project;
};
export const mountFn = async (
	options: Omit<Parameters<typeof createFixtureFn>[0], "family"> = {},
) => {
	const f = await createFixtureFn({
		...options,
		family: "sfx",
	});
	await act(async () => {
		for (const id of [
			"visual-a",
			"visual-b",
		]) {
			const before = projectFn(id);
			RendererAtomRegistry.set(EditorProjectAtom(id), {
				replacement: {
					...before,
					config: {
						...before.config,
						sfx: {
							events: {
								"job:started": "old-start",
								"item:spawned": "shared-sfx",
							},
						},
					},
					resources: [
						...before.resources.filter(({ type }) => type !== "sfx"),
						...[
							"old-start",
							"shared-sfx",
							"unused-sfx",
						].map((uid) => ({
							uid,
							title: uid,
							type: "sfx" as const,
							size: 1,
							version: "1",
						})),
					],
				},
			});
		}
	});
	f.refreshProjectFn.mockImplementation(async () => {
		const current = projectFn();
		return {
			type: "success",
			value: serializeProjectFn({
				...readProjectDescriptorFn(current),
				config: current.config,
				resources: current.resources,
				revision: current.revision + 1,
			}),
		};
	});
	return {
		...f,
		drainFn: () =>
			RendererRuntime.runPromise(f.admission.admitWriteFx("replace-config", Effect.void)),
		closeFn: async () => {
			await f.closeFn();
			current = undefined;
		},
	};
};
export const dragFn = async (target: Element, type: string) => {
	const event = new Event(type, {
		bubbles: true,
		cancelable: true,
	});
	Object.defineProperty(event, "dataTransfer", {
		value: {
			setData: vi.fn(),
			effectAllowed: "",
			dropEffect: "",
		},
	});
	await act(async () => target.dispatchEvent(event));
	return event;
};
export const slotFn = (host: HTMLElement, event = "job:started") => {
	const slot = host.querySelector(`[data-ui="EditorSfxSlot"][data-event="${event}"]`);
	if (!slot) throw new Error("Missing slot.");
	return slot;
};
export const rowFn = (host: HTMLElement, uid = "unused-sfx") => {
	const row = [
		...host.querySelectorAll('[data-ui="EditorSfxRow"]'),
	].find((row) => row.textContent?.includes(uid));
	if (!row) throw new Error("Missing SFX row.");
	return row;
};

export { selectionFn } from "~test/resource-authoring/ui/EditorVisualCatalog.shortcuts.test/fixture";
