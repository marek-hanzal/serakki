// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { createStudioUnsavedChangesOwnerFx } from "~/authoring-session/fx/createStudioUnsavedChangesOwnerFx";
import { StudioUnsavedChangesOwnerAtom } from "~/authoring-session/atom/StudioUnsavedChangesOwnerAtom";
import { StudioUnsavedChangesDialog } from "~/authoring-shell/ui/StudioUnsavedChangesDialog";
import type { useStudioUnsavedChangesDialogController } from "~/authoring-shell/ui/useStudioUnsavedChangesDialogController";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const observed = vi.hoisted<{
	current?: useStudioUnsavedChangesDialogController.Output;
}>(() => ({}));
vi.mock(
	"~/authoring-shell/ui/useStudioUnsavedChangesDialogController",
	async (importOriginalFn) => {
		const original =
			await importOriginalFn<
				typeof import("~/authoring-shell/ui/useStudioUnsavedChangesDialogController")
			>();
		return {
			useStudioUnsavedChangesDialogController: (
				props: useStudioUnsavedChangesDialogController.Props,
			) => {
				const control = original.useStudioUnsavedChangesDialogController(props);
				observed.current = control;
				return control;
			},
		};
	},
);

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	observed.current = undefined;
	document.body.replaceChildren();
});

const draftFn = () => ({
	discardFn: vi.fn(),
	isDirtyFn: () => true,
	isValidFn: () => true,
	ownsRouteFn: () => false,
	saveFn: vi.fn(async () => true),
});
const mountFn = async () => {
	const owner = Effect.runSync(createStudioUnsavedChangesOwnerFx());
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registry.set(StudioUnsavedChangesOwnerAtom, owner);
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	let mounted = true;
	const unmountFn = async () => {
		if (!mounted) return;
		await act(async () => root.unmount());
		mounted = false;
	};
	cleanups.push(async () => {
		await unmountFn();
		owner.discardAllFn();
		registry.dispose();
	});
	await act(async () =>
		root.render(
			<RegistryContext.Provider value={registry}>
				<TranslationTestProvider>
					<StudioUnsavedChangesDialog />
				</TranslationTestProvider>
			</RegistryContext.Provider>,
		),
	);
	const openFn = async () => {
		let leaving: Promise<boolean> | undefined;
		await act(async () => {
			leaving = owner.requestLeaveFn();
		});
		await vi.waitFor(() => expect(owner.getSnapshotFn().promptOpen).toBe(true));
		if (leaving === undefined || observed.current === undefined)
			throw new Error("Expected a mounted leave prompt.");
		return {
			leaving,
			control: observed.current,
		};
	};
	return {
		owner,
		container,
		openFn,
		unmountFn,
	};
};

it("rejects old Discard when a successor draft replaces the prompt", async () => {
	const f = await mountFn();
	const first = draftFn();
	await act(async () => {
		f.owner.registerFn("draft", first);
	});
	const old = await f.openFn();
	const successor = draftFn();
	await act(async () => {
		f.owner.registerFn("draft", successor);
	});
	await expect(old.leaving).resolves.toBe(false);
	const next = await f.openFn();
	await act(async () => old.control.discardFn());

	expect(f.owner.getSnapshotFn().promptOpen).toBe(true);
	expect(successor.saveFn).not.toHaveBeenCalled();
	expect(successor.discardFn).not.toHaveBeenCalled();
	await act(async () => next.control.cancelFn());
	await expect(next.leaving).resolves.toBe(false);
});

it("routes Escape through the current dialog's guarded Discard", async () => {
	const f = await mountFn();
	const draft = draftFn();
	await act(async () => {
		f.owner.registerFn("draft", draft);
	});
	const current = await f.openFn();
	const button = f.container.querySelector<HTMLButtonElement>("button");
	if (button === null) throw new Error("Expected decision control.");
	await act(async () =>
		button.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				bubbles: true,
				cancelable: true,
			}),
		),
	);
	await expect(current.leaving).resolves.toBe(true);
	expect(draft.discardFn).toHaveBeenCalledOnce();
});

it("keeps an accepted Save settling after the dialog unmounts without admitting old decisions", async () => {
	const f = await mountFn();
	const draft = draftFn();
	const completion = Promise.withResolvers<boolean>();
	draft.saveFn.mockReturnValueOnce(completion.promise);
	await act(async () => {
		f.owner.registerFn("draft", draft);
	});
	const current = await f.openFn();
	let saving: Promise<void> | undefined;
	await act(async () => {
		saving = current.control.saveFn();
		void current.control.cancelFn();
		void current.control.discardFn();
	});
	expect(f.owner.getSnapshotFn().saving).toBe(true);
	await f.unmountFn();
	await current.control.saveFn();
	completion.resolve(true);
	await saving;
	await expect(current.leaving).resolves.toBe(true);
	expect(draft.saveFn).toHaveBeenCalledOnce();
	expect(draft.discardFn).not.toHaveBeenCalled();
});
