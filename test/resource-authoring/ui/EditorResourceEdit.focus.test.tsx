// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { Overlay } from "~/ui/ui/Overlay";
import { mountResourceFn } from "./ResourceDraftPublication.test/fixture";

// Media transport has its own suites; keep resource edit, native fields, Shell and Overlay real.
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
const titleFn = (host: HTMLElement) => {
	const field = host.querySelector<HTMLInputElement>("[data-ui='EditorTextControlInput']");
	if (field === null) throw new Error("Resource title missing.");
	return field;
};
const editFn = (field: HTMLInputElement, value: string) =>
	act(() => {
		Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
			field,
			value,
		);
		field.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});

it.each([
	"artwork",
	"image",
	"music",
	"sfx",
] as const)(
	"keeps a covering confirmation focused on %s edit arrival and does not replay after publication or closure",
	async (type) => {
		const host = document.createElement("div");
		document.body.append(host);
		const root = createRoot(host);
		cleanups.push(async () => {
			await act(() => root.unmount());
			host.remove();
		});
		await act(() =>
			root.render(
				<Overlay
					layer="confirmation"
					onCloseFn={() => undefined}
				>
					<input defaultValue="Upper draft" />
				</Overlay>,
			),
		);
		const foreground = host.querySelector("input");
		expect(document.activeElement).toBe(foreground);
		const f = await mountResourceFn(type);
		cleanups.push(f.cleanupFn);
		expect(document.activeElement).toBe(foreground);
		await f.publishFn("Published title");
		expect(titleFn(f.host).value).toBe("Published title");
		expect(document.activeElement).toBe(foreground);
		expect(foreground?.value).toBe("Upper draft");
		expect(f.owner.getSnapshotFn().hasDirtySession).toBe(false);
		await act(() => root.render(null));
		expect(document.activeElement).not.toBe(titleFn(f.host));
		await editFn(titleFn(f.host), "Kept resource draft");
		const destination = document.createElement("input");
		document.body.append(destination);
		cleanups.push(async () => destination.remove());
		destination.focus();
		await f.publishFn("Peer title");
		expect(document.activeElement).toBe(destination);
		expect(titleFn(f.host).value).toBe("Kept resource draft");
		expect(f.owner.getSnapshotFn().hasDirtySession).toBe(true);
		expect(f.writeFn).not.toHaveBeenCalled();
	},
);

it.each([
	"image",
	"music",
] as const)("focuses uncovered %s edit once without replaying on draft edits", async (type) => {
	const f = await mountResourceFn(type);
	cleanups.push(f.cleanupFn);
	const title = titleFn(f.host);
	expect(document.activeElement).toBe(title);
	const save = f.host.querySelector<HTMLButtonElement>('[data-action="save changes"]');
	await editFn(title, "Local draft");
	save?.focus();
	await editFn(title, "Still editing");
	expect(document.activeElement).toBe(save);
	expect(f.writeFn).not.toHaveBeenCalled();
});
