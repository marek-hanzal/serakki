// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { Overlay } from "~/ui/ui/Overlay";
import { mountResourceFn } from "./ResourceDraftPublication.test/fixture";

vi.mock("~/authoring-session/ui/useResourceUrl", () => ({
	useResourceUrl: () => undefined,
}));
vi.mock("~/authoring-session/ui/useResourceUrls", () => ({
	useResourceUrls: () => new Map(),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0).reverse()) await cleanupFn();
	vi.restoreAllMocks();
});
const mountFn = async (type: "artwork" | "image" = "image") => {
	const f = await mountResourceFn(type);
	cleanups.push(f.cleanupFn);
	const frames: FrameRequestCallback[] = [];
	vi.stubGlobal("requestAnimationFrame", (frameFn: FrameRequestCallback) => {
		frames.push(frameFn);
		return frames.length;
	});
	const title = f.host.querySelector<HTMLInputElement>('[data-ui="EditorTextControlInput"]');
	const save = f.host.querySelector<HTMLButtonElement>('[data-action="save changes"]');
	if (title === null || save === null) throw new Error("Missing visual edit controls.");
	const editFn = (value: string) =>
		act(() => {
			Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
				title,
				value,
			);
			title.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
	const failSaveFn = async () => {
		await editFn("");
		await act(async () => {
			save.focus();
			save.click();
		});
		await vi.waitFor(() => expect(title.dataset.uiInvalid).toBe("true"));
	};
	return {
		...f,
		title,
		save,
		editFn,
		failSaveFn,
		flushFramesFn: () =>
			act(() => {
				for (const frameFn of frames.splice(0)) frameFn(0);
			}),
	};
};

it.each([
	"artwork",
	"image",
] as const)("focuses only its own invalid %s title", async (type) => {
	const foreign = document.createElement("input");
	foreign.dataset.uiInvalid = "true";
	document.body.prepend(foreign);
	cleanups.push(async () => foreign.remove());
	const f = await mountFn(type);
	await f.failSaveFn();
	await f.flushFramesFn();
	expect(document.activeElement).toBe(f.title);
	expect(f.title.value).toBe("");
	expect(f.writeFn).not.toHaveBeenCalled();
});

it("leaves a covering confirmation's focus and draft intact after failed validation", async () => {
	const f = await mountFn();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	cleanups.push(async () => {
		await act(() => root.unmount());
		host.remove();
	});
	await f.editFn("");
	// Commit the covering surface before asynchronous validation reports its failure.
	await act(async () => {
		f.save.focus();
		f.save.click();
		root.render(
			<Overlay
				layer="confirmation"
				onCloseFn={() => undefined}
			>
				<input defaultValue="Upper draft" />
			</Overlay>,
		);
	});
	const foreground = host.querySelector("input");
	expect(document.activeElement).toBe(foreground);
	await f.flushFramesFn();
	expect(document.activeElement).toBe(foreground);
	expect(f.title.value).toBe("");
	expect(f.owner.getSnapshotFn().hasDirtySession).toBe(true);
	expect(f.writeFn).not.toHaveBeenCalled();
	await act(() => root.render(null));
	await f.publishFn("Peer title");
	expect(document.activeElement).not.toBe(f.title);
	expect(f.title.value).toBe("");
});

it("does not replay validation focus after correcting the draft", async () => {
	const f = await mountFn();
	await f.failSaveFn();
	await f.editFn("Corrected draft");
	const destination = document.createElement("input");
	const foreign = document.createElement("input");
	foreign.dataset.uiInvalid = "true";
	document.body.append(foreign, destination);
	cleanups.push(async () => {
		foreign.remove();
		destination.remove();
	});
	destination.focus();
	await f.flushFramesFn();
	expect(document.activeElement).toBe(destination);
	expect(f.title.value).toBe("Corrected draft");
	expect(f.writeFn).not.toHaveBeenCalled();
});

it("lets a repeated failed Save focus the same draft again", async () => {
	const f = await mountFn();
	await f.failSaveFn();
	await f.flushFramesFn();
	expect(document.activeElement).toBe(f.title);
	await act(async () => {
		f.save.focus();
		f.save.click();
	});
	await f.flushFramesFn();
	expect(document.activeElement).toBe(f.title);
	expect(f.writeFn).not.toHaveBeenCalled();
});
