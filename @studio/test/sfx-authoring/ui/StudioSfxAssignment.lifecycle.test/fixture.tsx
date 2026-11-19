import { act } from "react";
import { vi } from "vitest";
import { Effect } from "effect";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readProjectDescriptorFn } from "~studio/project-authoring/fn/readProjectDescriptorFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import type { useStudioSfxManagerController } from "~studio/sfx-authoring/ui/useStudioSfxManagerController";
import { createFixtureFn } from "~test/resource-authoring/ui/StudioVisualCatalog.shortcuts.test/fixture";
const Uids = {
	unusedSfx: 6047,

	oldStart: 6045,

	sharedSfx: 6046,
};

let current: useStudioSfxManagerController.Output | undefined;
export const observeFn = (value: useStudioSfxManagerController.Output) => {
	current = value;
	return value;
};
export const readFn = () => {
	if (!current) throw new Error("Missing SFX controller.");
	return current;
};
export const projectFn = (id = "visual-a") => {
	const project = RendererAtomRegistry.get(StudioProjectAtom(id));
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
			RendererAtomRegistry.set(StudioProjectAtom(id), {
				replacement: {
					...before,
					config: {
						...before.config,
						sfx: {
							events: {
								"job:started": Uids.oldStart,
								"item:spawned": Uids.sharedSfx,
							},
						},
					},
					resources: [
						...before.resources.filter(({ type }) => type !== "sfx"),
						...[
							{
								uid: Uids.oldStart,
								title: "old-start",
							},
							{
								uid: Uids.sharedSfx,
								title: "shared-sfx",
							},
							{
								uid: Uids.unusedSfx,
								title: "unused-sfx",
							},
						].map(({ uid, title }) => ({
							uid,
							title,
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
	const slot = host.querySelector(`[data-ui="StudioSfxSlot"][data-event="${event}"]`);
	if (!slot) throw new Error("Missing slot.");
	return slot;
};
export const rowFn = (host: HTMLElement, uid = "unused-sfx") => {
	const row = [
		...host.querySelectorAll('[data-ui="StudioSfxRow"]'),
	].find((row) => row.textContent?.includes(uid));
	if (!row) throw new Error("Missing SFX row.");
	return row;
};

export { selectionFn } from "~test/resource-authoring/ui/StudioVisualCatalog.shortcuts.test/fixture";
