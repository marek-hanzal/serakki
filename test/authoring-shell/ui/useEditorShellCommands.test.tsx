// @vitest-environment jsdom

import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import { useEditorUnsavedChangesRegistration } from "~/authoring-session/ui/useEditorUnsavedChangesRegistration";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigation";
import { useEditorShellCommands } from "~/authoring-shell/ui/useEditorShellCommands";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";
import { UnavailableEditorProjectRepository } from "~test/support/createTestRendererRuntime";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const registry = RendererAtomRegistry;
const owner = Effect.runSync(createEditorUnsavedChangesOwnerFx());
const admission = Effect.runSync(createProjectWriteAdmissionFx);
let awaitIdleFn = vi.fn<() => Promise<void>>(async () => undefined);
let root: ReturnType<typeof createRoot> | undefined;

beforeAll(async () => {
	Reflect.deleteProperty(window, "serakki");
	registry.set(EditorUnsavedChangesOwnerAtom, owner);
	await Effect.runPromise(
		RendererRuntime.installFx(
			Layer.mergeAll(
				Layer.succeed(AtomRegistry.AtomRegistry, registry),
				Layer.succeed(ProjectWriteAdmission, admission),
				Layer.succeed(ProjectRepository, {
					...UnavailableEditorProjectRepository,
					awaitIdleFx: Effect.promise(() => awaitIdleFn()),
				}),
			),
		),
	);
});

beforeEach(() => {
	awaitIdleFn = vi.fn<() => Promise<void>>(async () => undefined);
});

afterEach(async () => {
	await act(async () => root?.unmount());
	root = undefined;
	document.body.replaceChildren();
});

afterAll(async () => {
	await RendererRuntime.dispose();
	registry.dispose();
});

const gateFn = () => {
	let resolveFn: () => void = () => undefined;
	const promise = new Promise<void>((resolve) => {
		resolveFn = resolve;
	});
	return {
		promise,
		resolveFn,
	};
};

const renderFn = async ({
	dirty = false,
	leaveFn,
}: {
	readonly dirty?: boolean;
	readonly leaveFn: () => Promise<void>;
}) => {
	const Probe = () => {
		useEditorUnsavedChangesRegistration({
			id: "draft",
			discardFn: () => undefined,
			isDirtyFn: () => dirty,
			isValidFn: () => true,
			ownsRouteFn: () => false,
			saveFn: async () => true,
		});
		const commands = useEditorShellCommands({
			projectId: "project",
		});
		return createElement("button", {
			"data-ui": "ExitProbe",
			disabled: commands.exit.disabled,
			onClick: commands.exit.closeFn,
		});
	};
	const router = createRouter({
		routeTree: createRootRoute({
			component: Probe,
		}),
		history: createMemoryHistory({
			initialEntries: [
				"/",
			],
		}),
	});
	await router.load();
	const container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
	await act(async () => {
		root?.render(
			createElement(
				RegistryContext.Provider,
				{
					value: registry,
				},
				createElement(
					TranslationTestProvider,
					null,
					createElement(
						EditorHostNavigationProvider,
						{
							value: {
								leaveFn,
							},
						},
						createElement(RouterProvider, {
							router,
						}),
					),
				),
			),
		);
	});
	const button = container.querySelector<HTMLButtonElement>('[data-ui="ExitProbe"]');
	if (button === null) throw new Error("Missing shell exit probe.");
	return button;
};

describe("Editor shell host leave", () => {
	it("holds the selected host leave until project writes settle without native services", async () => {
		const writes = gateFn();
		const host = gateFn();
		awaitIdleFn.mockImplementationOnce(() => writes.promise);
		const leaveFn = vi.fn(() => host.promise);
		const button = await renderFn({
			leaveFn,
		});
		await act(async () => button.click());
		await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledOnce());
		expect(leaveFn).not.toHaveBeenCalled();
		expect(button.disabled).toBe(true);
		await act(async () => writes.resolveFn());
		await vi.waitFor(() => expect(leaveFn).toHaveBeenCalledOnce());
		expect(leaveFn).toHaveBeenCalledWith("exit");
		expect(button.disabled).toBe(true);
		await act(async () => host.resolveFn());
		await vi.waitFor(() => expect(button.disabled).toBe(false));
	});

	it("keeps a canceled dirty draft in the Editor without calling the host", async () => {
		const leaveFn = vi.fn(async () => undefined);
		const button = await renderFn({
			dirty: true,
			leaveFn,
		});
		await act(async () => button.click());
		await vi.waitFor(() => expect(owner.getSnapshotFn().promptOpen).toBe(true));
		await act(async () => owner.decideFn("cancel"));
		expect(awaitIdleFn).not.toHaveBeenCalled();
		expect(leaveFn).not.toHaveBeenCalled();
		expect(button.disabled).toBe(false);
	});

	it("allows another exit after the selected host rejects leaving", async () => {
		const leaveFn = vi.fn(async () => undefined);
		leaveFn.mockRejectedValueOnce(new Error("Host could not leave."));
		const button = await renderFn({
			leaveFn,
		});
		await act(async () => button.click());
		await vi.waitFor(() => expect(leaveFn).toHaveBeenCalledOnce());
		expect(button.disabled).toBe(false);
		await act(async () => button.click());
		await vi.waitFor(() => expect(leaveFn).toHaveBeenCalledTimes(2));
		expect(button.disabled).toBe(false);
	});

	it("rechecks replacement admission after write settlement before calling the host", async () => {
		const writes = gateFn();
		awaitIdleFn.mockImplementationOnce(() => writes.promise);
		const leaveFn = vi.fn(async () => undefined);
		const button = await renderFn({
			leaveFn,
		});
		await act(async () => button.click());
		await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledOnce());
		const releaseFx = await Effect.runPromise(
			admission.acquireReplacementFx("refresh-project", () => false),
		);
		try {
			await act(async () => writes.resolveFn());
			await vi.waitFor(() => expect(button.disabled).toBe(false));
			expect(leaveFn).not.toHaveBeenCalled();
		} finally {
			Effect.runSync(releaseFx);
		}
	});
});
