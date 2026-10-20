// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { ItemSpotlight } from "~/ui/ui/ItemSpotlight";
import { Overlay } from "~/ui/ui/Overlay";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
});
const mountFn = () => {
	const host = document.createElement("div");
	const opener = document.createElement("button");
	document.body.append(opener, host);
	opener.focus();
	const root = createRoot(host);
	cleanups.push(async () => {
		await act(() => root.unmount());
		host.remove();
		opener.remove();
	});
	const renderFn = ({
		picker = true,
		cover = false,
		canRestoreFocusFn,
	}: {
		readonly picker?: boolean;
		readonly cover?: boolean;
		readonly canRestoreFocusFn?: () => boolean;
	} = {}) =>
		act(() =>
			root.render(
				<>
					{cover ? (
						<Overlay
							layer="confirmation"
							onCloseFn={() => undefined}
						>
							<input
								data-ui="ConfirmationDraft"
								defaultValue="Keep confirmation"
							/>
						</Overlay>
					) : null}
					{picker ? (
						<ItemSpotlight
							canRestoreFocusFn={canRestoreFocusFn}
							dataUi="FocusSpotlight"
							emptyMessage="Empty"
							onCloseFn={() => undefined}
							onSelectItemFn={() => undefined}
							options={[
								{
									itemUid: "draft",
									label: "Draft",
									terms: [
										"draft",
									],
									artwork: null,
								},
							]}
							placement="viewport"
						/>
					) : null}
				</>,
			),
		);
	const inputFn = () => {
		const input = host.querySelector<HTMLInputElement>('[data-ui="FocusSpotlight"] input');
		if (input === null) throw new Error("Missing picker input.");
		return input;
	};
	return {
		host,
		opener,
		renderFn,
		inputFn,
	};
};

it("does not autofocus a picker mounted below an existing confirmation", async () => {
	const f = mountFn();
	await f.renderFn({
		picker: false,
		cover: true,
	});
	const foreground = f.host.querySelector('[data-ui="ConfirmationDraft"]');
	expect(document.activeElement).toBe(foreground);
	await f.renderFn({
		cover: true,
	});
	expect(document.activeElement).toBe(foreground);
	await f.renderFn();
	// Closing the cover must not replay the covered mount's autofocus request.
	expect(document.activeElement).toBe(f.opener);
});

it("keeps confirmation focus when its covered picker unmounts", async () => {
	const f = mountFn();
	await f.renderFn();
	expect(document.activeElement).toBe(f.inputFn());
	await f.renderFn({
		cover: true,
	});
	const foreground = f.host.querySelector('[data-ui="ConfirmationDraft"]');
	expect(document.activeElement).toBe(foreground);
	await f.renderFn({
		picker: false,
		cover: true,
	});
	expect(document.activeElement).toBe(foreground);
});

it("preserves the query and foreground across callback replacement and applies current return permission", async () => {
	const f = mountFn();
	await f.renderFn({
		canRestoreFocusFn: () => true,
	});
	const input = f.inputFn();
	await act(() => {
		Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
			input,
			"draft",
		);
		input.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
	await f.renderFn({
		cover: true,
		canRestoreFocusFn: () => true,
	});
	const foreground = f.host.querySelector('[data-ui="ConfirmationDraft"]');
	expect(document.activeElement).toBe(foreground);
	expect(f.inputFn()).toBe(input);
	expect(input.value).toBe("draft");
	await f.renderFn({
		canRestoreFocusFn: () => false,
	});
	// The confirmation returns to the same draft, without reopening the picker's focus lifetime.
	expect(document.activeElement).toBe(input);
	const restore = vi.spyOn(f.opener, "focus");
	await f.renderFn({
		picker: false,
	});
	expect(restore).not.toHaveBeenCalled();
});

it("does not restore behind a remaining confirmation even when focus falls back to body", async () => {
	const f = mountFn();
	await f.renderFn();
	await f.renderFn({
		cover: true,
	});
	const foreground = f.host.querySelector<HTMLInputElement>('[data-ui="ConfirmationDraft"]');
	foreground?.blur();
	expect(document.activeElement).toBe(document.body);
	const restore = vi.spyOn(f.opener, "focus");
	await f.renderFn({
		picker: false,
		cover: true,
	});
	expect(restore).not.toHaveBeenCalled();
});

it("returns focus from a picker result but preserves an already focused destination", async () => {
	const f = mountFn();
	await f.renderFn();
	const result = f.host.querySelector<HTMLButtonElement>('[data-ui="ItemSpotlightOption"]');
	if (result === null) throw new Error("Missing picker result.");
	result.focus();
	await f.renderFn({
		picker: false,
	});
	expect(document.activeElement).toBe(f.opener);
	await f.renderFn();
	const destination = document.createElement("input");
	f.host.append(destination);
	destination.focus();
	await f.renderFn({
		picker: false,
	});
	expect(document.activeElement).toBe(destination);
});
