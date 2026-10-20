// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { Effect } from "effect";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorShell } from "~/authoring-shell/ui/EditorShell";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigationProvider";
import { EditorArtworkDeleteSection } from "~/artwork-authoring/ui/EditorArtworkDeleteSection";
import { EditorArtworkDetail } from "~/artwork-authoring/ui/EditorArtworkDetail";
import { EditorArtworkSectionHelp } from "~/artwork-authoring/ui/EditorArtworkSectionHelp";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";
import {
	editorTestPayload,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => useAtomValue(EditorProjectAtom("artwork-delete-session")),
}));
vi.mock("~/authoring-session/ui/useEditorProjectSearch", () => ({
	useEditorProjectSearch: () =>
		useTestEditorProjectSearch(useAtomValue(EditorProjectAtom("artwork-delete-session"))),
}));
vi.mock("~/authoring-form/ui/EditorItemThumbnail", () => ({
	EditorItemThumbnail: () => null,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	true,
	false,
])("publishes deletion and preserves navigation ownership (departed: %s)", async (departed) => {
	const project: ProjectPayloadSchema.Type = {
		projectId: "artwork-delete-session",
		title: editorTestPayload.config.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 0,
		config: prepareGameConfigFn(editorTestPayload.config),
		resources: [
			...editorTestResources,
			{
				uid: "unused",
				title: "unused",
				type: "artwork",
				size: 1,
				version: "1",
			},
		],
	};
	const atom = EditorProjectAtom(project.projectId);
	const releaseFn = RendererAtomRegistry.mount(atom);
	RendererAtomRegistry.set(atom, {
		replacement: project,
	});
	let finishFn!: (value: unknown) => void;
	const response = new Promise<unknown>((resolveFn) => {
		finishFn = resolveFn;
	});
	const deleteResourceFn = vi.fn(() => response);
	vi.stubGlobal("serakki", {
		editor: {
			deleteResourceFn,
		},
		lifecycle: {
			onCloseFailedFn: () => () => undefined,
		},
	});
	vi.stubGlobal("scrollTo", vi.fn());
	const rootRoute = createRootRoute();
	const editor = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: () => (
			<EditorShell>
				<Outlet />
			</EditorShell>
		),
	});
	const deletion = createRoute({
		getParentRoute: () => editor,
		path: "artwork/$resourceUid/detail/delete",
		component: () => (
			<EditorArtworkDetail
				filter="unused"
				query=""
				resourceUid="unused"
				help={EditorArtworkSectionHelp.delete}
			>
				<EditorArtworkDeleteSection
					filter="unused"
					query=""
					resourceUid="unused"
				/>
			</EditorArtworkDetail>
		),
	});
	const notes = createRoute({
		getParentRoute: () => editor,
		path: "notes",
		component: () => <div>Notes</div>,
	});
	const artwork = createRoute({
		getParentRoute: () => editor,
		path: "artwork",
		component: () => <div>Artwork</div>,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			editor.addChildren([
				deletion,
				notes,
				artwork,
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/desktop/studio/artwork-delete-session/artwork/unused/detail/delete",
			],
		}),
		defaultPendingMs: 60000,
	});
	await router.load();
	await RendererRuntime.runPromise(Effect.void);
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	try {
		await act(async () =>
			root.render(
				<RegistryContext.Provider value={RendererAtomRegistry}>
					<TranslationTestProvider>
						<EditorHostNavigationProvider
							value={{
								leaveFn: async () => {
									throw new Error("Unexpected host exit.");
								},
							}}
						>
							<RouterProvider router={router} />
						</EditorHostNavigationProvider>
					</TranslationTestProvider>
				</RegistryContext.Provider>,
			),
		);
		await act(async () =>
			host.querySelector<HTMLButtonElement>('[data-ui="EditorArtworkDeleteOpen"]')!.click(),
		);
		await act(async () =>
			host
				.querySelector<HTMLButtonElement>('[data-ui="EditorArtworkDeleteConfirm"]')!
				.click(),
		);
		await vi.waitFor(() => expect(deleteResourceFn).toHaveBeenCalledOnce());
		expect(
			host.querySelector<HTMLButtonElement>('[data-ui="EditorArtworkDeleteConfirm"]')!
				.disabled,
		).toBe(true);
		if (departed) {
			await act(async () => {
				document.dispatchEvent(
					new KeyboardEvent("keydown", {
						key: "n",
						code: "KeyN",
						ctrlKey: true,
						shiftKey: true,
						bubbles: true,
						cancelable: true,
					}),
				);
				await Promise.resolve();
			});
			await vi.waitFor(() =>
				expect(router.state.location.pathname).toBe(
					"/desktop/studio/artwork-delete-session/notes",
				),
			);
			expect(host.querySelector('[data-ui="EditorArtworkDeleteDialog"]')).toBeNull();
		}
		await act(async () => {
			finishFn({
				type: "success",
				value: {
					...serializeProjectFn(project),
					revision: 1,
					updatedAtMs: 2,
					resources: editorTestResources,
				},
			});
			await response;
		});
		await vi.waitFor(() => expect(RendererAtomRegistry.get(atom)?.revision).toBe(1));
		await act(async () => {
			await Promise.resolve();
		});
		expect(router.state.location.pathname).toBe(
			`/desktop/studio/artwork-delete-session/${departed ? "notes" : "artwork"}`,
		);
	} finally {
		finishFn({
			type: "failure",
			error: {
				operation: "delete-resource",
				message: "Stopped",
			},
		});
		await act(async () => root.unmount());
		releaseFn();
		host.remove();
		vi.unstubAllGlobals();
	}
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
