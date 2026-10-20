// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { ProjectIdDialogForm } from "~/project-authoring/ui/ProjectIdDialogForm";
import { Overlay } from "~/ui/ui/Overlay";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	vi.unstubAllGlobals();
	document.body.replaceChildren();
});

it.each([
	"modal",
	"confirmation",
] as const)("does not move deferred validation focus beneath a covering %s", async (layer) => {
	const frames: FrameRequestCallback[] = [];
	vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
		frames.push(callback),
	);
	vi.stubGlobal("cancelAnimationFrame", vi.fn());
	const lower = document.createElement("div");
	const upper = document.createElement("div");
	// Confirmation priority must hold even when its owner precedes the modal in the DOM.
	document.body.append(
		...(layer === "confirmation"
			? [
					upper,
					lower,
				]
			: [
					lower,
					upper,
				]),
	);
	const lowerRoot = createRoot(lower);
	const upperRoot = createRoot(upper);
	roots.push(lowerRoot, upperRoot);
	const submitFn = vi.fn();
	const cancelFn = vi.fn();
	await act(async () => {
		lowerRoot.render(
			<TranslationTestProvider>
				<ProjectIdDialogForm
					initialProjectId="unchanged-draft"
					unchangedProjectId="unchanged-draft"
					mode="rename"
					onCancelFn={cancelFn}
					onSubmitFn={submitFn}
					pending={false}
				/>
			</TranslationTestProvider>,
		);
	});
	const form = lower.querySelector("form");
	const input = lower.querySelector<HTMLInputElement>('input[name="projectId"]');
	const cancel = lower.querySelector<HTMLButtonElement>(
		'button[data-action="cancel project identity change"]',
	);
	if (form === null || input === null || cancel === null)
		throw new Error("Project dialog missing.");
	await act(async () => form.requestSubmit());
	const frame = frames.at(-1);
	if (frame === undefined) throw new Error("Validation focus was not scheduled.");
	await act(async () => {
		upperRoot.render(
			<Overlay
				layer={layer}
				onCloseFn={vi.fn()}
			>
				<button data-action="keep foreground focus">Foreground control</button>
			</Overlay>,
		);
	});
	const foreground = upper.querySelector("button");
	expect(document.activeElement).toBe(foreground);
	await act(async () => frame(0));
	expect(document.activeElement).toBe(foreground);
	expect(input.value).toBe("unchanged-draft");
	expect(input.dataset.uiInvalid).toBe("true");
	expect(submitFn).not.toHaveBeenCalled();
	expect(cancelFn).not.toHaveBeenCalled();
	await act(async () => upperRoot.render(null));
	cancel.focus();
	await act(async () => form.requestSubmit());
	const retryFrame = frames.at(-1);
	if (retryFrame === undefined || retryFrame === frame) throw new Error("Retry focus missing.");
	await act(async () => retryFrame(0));
	expect(document.activeElement).toBe(input);
});
