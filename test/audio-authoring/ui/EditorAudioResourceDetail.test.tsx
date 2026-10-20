// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { match } from "ts-pattern";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorShell } from "~/authoring-shell/ui/EditorShell";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigationProvider";
import { EditorAudioResourceDetail } from "~/audio-authoring/ui/EditorAudioResourceDetail";

import { TranslationTestProvider } from "~test/support/TranslationTestProvider";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";

const state = vi.hoisted(() => ({
	projectId: "",
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => useAtomValue(EditorProjectAtom(state.projectId)),
}));
vi.mock("~/authoring-session/ui/useEditorProjectSearch", () => ({
	useEditorProjectSearch: () =>
		useTestEditorProjectSearch(useAtomValue(EditorProjectAtom(state.projectId))),
}));
vi.mock("~/authoring-session/ui/useResourceUrls", () => ({
	useResourceUrls: () => new Map(),
}));
vi.mock("~/project-note/ui/useProjectNotes", () => ({
	useProjectNotes: () => ({
		loaded: true,
		notes: [],
	}),
}));
vi.mock("~/authoring-form/ui/EditorItemThumbnail", () => ({
	EditorItemThumbnail: () => null,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	"music",
	"sfx",
] as const)(
	"keeps %s metadata drafts and late saves bound to their resource across guarded navigation",
	async (type) => {
		state.projectId = `audio-${type}`;
		let project: ProjectPayloadSchema.Type = {
			projectId: state.projectId,
			title: editorTestPayload.config.meta.title,
			version: {
				major: 1,
				minor: 0,
			},
			createdAtMs: 1,
			updatedAtMs: 1,
			revision: 0,
			config: prepareGameConfigFn({
				...editorTestPayload.config,
				...(type === "music"
					? {
							music: {
								playlist: [
									"second",
								],
							},
						}
					: {
							sfx: {
								events: {
									"job:started": "second",
								},
							},
						}),
			}),
			resources: [
				{
					uid: "first",
					type,
					title: "First recording",
					size: 10,
					version: "bytes-first",
				},
				{
					uid: "second",
					type,
					title: "Second recording",
					size: 20,
					version: "bytes-second",
				},
			],
		};
		const originalConfig = project.config;
		const atom = EditorProjectAtom(state.projectId);
		const releaseFn = RendererAtomRegistry.mount(atom);
		RendererAtomRegistry.set(atom, {
			replacement: project,
		});
		let completeFirstFn!: () => void;
		const firstReply = new Promise<void>((resolveFn) => {
			completeFirstFn = resolveFn;
		});
		const saveResourceMetadataFn = vi.fn(
			async (request: { resourceUid: string; title: string }) => {
				if (request.resourceUid === "first") await firstReply;
				project = {
					...project,
					revision: project.revision + 1,
					resources: project.resources.map((resource) =>
						resource.uid === request.resourceUid
							? {
									...resource,
									title: request.title,
								}
							: resource,
					),
				};
				return {
					type: "success",
					value: serializeProjectFn(project),
				};
			},
		);
		const deleteResourceFn = vi.fn(async (request: { resourceUid: string }) => {
			project = {
				...project,
				revision: project.revision + 1,
				resources: project.resources.filter(({ uid }) => uid !== request.resourceUid),
				config: {
					...project.config,
					...(type === "music"
						? {
								music: {
									playlist: [],
								},
							}
						: {
								sfx: {
									events: {},
								},
							}),
				},
			};
			return {
				type: "success",
				value: serializeProjectFn(project),
			};
		});
		const audioConstructor = vi.fn();
		vi.stubGlobal("Audio", audioConstructor);
		vi.stubGlobal("serakki", {
			editor: {
				saveResourceMetadataFn,
				deleteResourceFn,
			},
			lifecycle: {
				onCloseFailedFn: () => () => undefined,
			},
		});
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
		const detail = createRoute({
			getParentRoute: () => editor,
			path: `${type}/$resourceUid/$sectionId`,
			component: () => {
				const { resourceUid, sectionId } = detail.useParams();
				// Keep the same route component mounted: the production detail must own its draft identity.
				return (
					<EditorAudioResourceDetail
						resourceUid={resourceUid}
						type={type}
						section={match(sectionId)
							.with("edit", () => "edit" as const)
							.with("delete", () => "delete" as const)
							.otherwise(() => "view" as const)}
					/>
				);
			},
		});
		const list = createRoute({
			getParentRoute: () => editor,
			path: type,
			component: () => <div>Library</div>,
		});
		const initialPath = `/desktop/studio/${state.projectId}/${type}/first/edit`;
		const router = createRouter({
			routeTree: rootRoute.addChildren([
				editor.addChildren([
					detail,
					list,
				]),
			]),
			history: createMemoryHistory({
				initialEntries: [
					initialPath,
				],
			}),
			defaultPendingMs: 60_000,
		});
		// Match renderer bootstrap before mounting process-owned Editor projections.
		await RendererRuntime.runPromise(Effect.void);
		await router.load();
		const host = document.createElement("div");
		document.body.append(host);
		const root = createRoot(host);
		const fieldFn = () =>
			host.querySelector<HTMLInputElement>('[data-ui="EditorTextControlInput"]')!;
		const changeFn = async (value: string) =>
			act(async () => {
				const input = fieldFn();
				Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
					input,
					value,
				);
				input.dispatchEvent(
					new Event("input", {
						bubbles: true,
					}),
				);
			});
		const shortcutFn = async () =>
			act(async () =>
				fieldFn().dispatchEvent(
					new KeyboardEvent("keydown", {
						key: "s",
						code: "KeyS",
						ctrlKey: true,
						bubbles: true,
						cancelable: true,
					}),
				),
			);
		const dialogButtonFn = async (label: string) =>
			act(async () => {
				const button = Array.from(
					host.querySelectorAll<HTMLButtonElement>(
						'[data-ui="EditorUnsavedChangesDialog"] button',
					),
				).find((candidate) => candidate.textContent === label);
				if (button === undefined) throw new Error(`Missing dialog ${label}`);
				button.click();
			});
		try {
			await act(async () =>
				root.render(
					<RegistryContext.Provider value={RendererAtomRegistry}>
						<TranslationTestProvider>
							<HotkeysProvider
								defaultOptions={{
									hotkey: {
										platform: "linux",
									},
								}}
							>
								<EditorHostNavigationProvider
									value={{
										leaveFn: async () => {
											throw new Error("Unexpected host exit.");
										},
									}}
								>
									<RouterProvider router={router} />
								</EditorHostNavigationProvider>
							</HotkeysProvider>
						</TranslationTestProvider>
					</RegistryContext.Provider>,
				),
			);
			expect(fieldFn().value).toBe("First recording");
			await changeFn("Draft for first");
			let navigation: Promise<void> | undefined;
			await act(async () => {
				navigation = router.navigate({
					to: `/desktop/studio/${state.projectId}/${type}/second/edit`,
				});
			});
			await vi.waitFor(() =>
				expect(host.querySelector('[data-ui="EditorUnsavedChangesDialog"]')).not.toBeNull(),
			);
			expect(router.state.location.pathname).toBe(initialPath);
			await dialogButtonFn("Cancel");
			expect(fieldFn().value).toBe("Draft for first");
			await shortcutFn();
			await vi.waitFor(() => expect(saveResourceMetadataFn).toHaveBeenCalledOnce());
			expect(saveResourceMetadataFn).toHaveBeenLastCalledWith({
				projectId: state.projectId,
				expectedRevision: 0,
				resourceUid: "first",
				title: "Draft for first",
			});
			await act(async () => {
				navigation = router.navigate({
					to: `/desktop/studio/${state.projectId}/${type}/second/edit`,
				});
			});
			await vi.waitFor(() =>
				expect(host.querySelector('[data-ui="EditorUnsavedChangesDialog"]')).not.toBeNull(),
			);
			await dialogButtonFn("Discard");
			await act(async () => {
				await navigation;
			});
			expect(fieldFn().value).toBe("Second recording");
			await act(async () => completeFirstFn());
			await vi.waitFor(() => expect(RendererAtomRegistry.get(atom)?.revision).toBe(1));
			expect(router.state.location.pathname).toBe(
				`/desktop/studio/${state.projectId}/${type}/second/edit`,
			);
			expect(fieldFn().value).toBe("Second recording");
			expect(audioConstructor).not.toHaveBeenCalled();
			await changeFn("Second renamed");
			await shortcutFn();
			await vi.waitFor(() =>
				expect(router.state.location.pathname).toBe(
					`/desktop/studio/${state.projectId}/${type}/second/view`,
				),
			);
			expect(saveResourceMetadataFn).toHaveBeenLastCalledWith({
				projectId: state.projectId,
				expectedRevision: 1,
				resourceUid: "second",
				title: "Second renamed",
			});
			expect(RendererAtomRegistry.get(atom)?.resources).toEqual([
				{
					...project.resources[0],
					title: "Draft for first",
				},
				{
					...project.resources[1],
					title: "Second renamed",
				},
			]);
			expect(RendererAtomRegistry.get(atom)?.config).toEqual(originalConfig);
			expect(audioConstructor).not.toHaveBeenCalled();
			await act(async () => {
				document.body.dispatchEvent(
					new KeyboardEvent("keydown", {
						key: "d",
						bubbles: true,
						cancelable: true,
					}),
				);
			});
			expect(
				host.querySelector('[data-ui="EditorAudioResourceUsage"]')?.textContent,
			).toContain(type === "music" ? "Playlist" : "Job started");
			await act(async () =>
				host.querySelector<HTMLButtonElement>('[data-ui="EditorAudioDeleteOpen"]')!.click(),
			);
			expect(deleteResourceFn).not.toHaveBeenCalled();
			await act(async () => {
				for (const key of [
					"v",
					"e",
					"d",
				])
					document.activeElement?.dispatchEvent(
						new KeyboardEvent("keydown", {
							key,
							bubbles: true,
							cancelable: true,
						}),
					);
			});
			expect(router.state.location.pathname).toBe(
				`/desktop/studio/${state.projectId}/${type}/second/delete`,
			);
			expect(host.querySelector('[data-ui="EditorAudioDeleteDialog"]')).not.toBeNull();
			expect(deleteResourceFn).not.toHaveBeenCalled();
			await act(async () =>
				host
					.querySelector<HTMLButtonElement>('[data-ui="EditorAudioDeleteConfirm"]')!
					.click(),
			);
			await vi.waitFor(() =>
				expect(router.state.location.pathname).toBe(
					`/desktop/studio/${state.projectId}/${type}`,
				),
			);
			await vi.waitFor(() =>
				expect(
					RendererAtomRegistry.get(atom)?.resources.some(({ uid }) => uid === "second"),
				).toBe(false),
			);
			expect(deleteResourceFn).toHaveBeenCalledWith({
				projectId: state.projectId,
				expectedRevision: 2,
				resourceUid: "second",
			});
		} finally {
			completeFirstFn();
			await act(async () => root.unmount());
			releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		}
	},
);

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
