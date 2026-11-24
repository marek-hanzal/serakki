// @vitest-environment jsdom
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { StudioShellNavigationContext } from "~studio/authoring-shell/ui/StudioShellNavigationContext";
import type { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioFormSave } from "~studio/studio-control/ui/useStudioFormSave";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

const Probe = ({ draft }: { readonly draft: useStudioCatalogEntryDraft.SaveState }) => {
	useStudioFormSave({
		draft,
	});
	return null;
};

const pressD = () =>
	act(async () => {
		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "d",
				bubbles: true,
				cancelable: true,
			}),
		);
	});

it.each([
	true,
	false,
])("discards a draft on D whether the entry is new: %s", async (isNew) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const discardFn = vi.fn();
	const draft = {
		isNew,
		dirty: true,
		pending: false,
		missing: false,
		canSave: true,
		saveFn: async () => true,
		discardFn,
	} satisfies useStudioCatalogEntryDraft.SaveState;
	const renderFn = (state: useStudioCatalogEntryDraft.SaveState) =>
		act(async () =>
			root.render(
				<HotkeysProvider>
					<StudioShellNavigationContext
						value={{
							enabled: true,
							canNavigateFn: () => true,
						}}
					>
						<Probe draft={state} />
					</StudioShellNavigationContext>
				</HotkeysProvider>,
			),
		);
	await renderFn({
		...draft,
		pending: true,
	});
	await pressD();
	expect(discardFn).not.toHaveBeenCalled();
	await renderFn(draft);
	await pressD();
	expect(discardFn).toHaveBeenCalledOnce();
});
