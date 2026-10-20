import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { TestEditorProjectTransport } from "~test/support/type/TestEditorProjectTransport";
import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, vi } from "vitest";

import type { EditorProjectTransport } from "~/project-authoring/type/EditorProjectTransport";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useEditorAudioResourceManagerController } from "~/audio-authoring/ui/useEditorAudioResourceManagerController";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorShell } from "~/authoring-shell/ui/EditorShell";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigationProvider";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { ProjectResourceUrlProvider } from "~/authoring-session/ui/ProjectResourceUrlProvider";
import { EditorProjectProvider } from "~/authoring-session/ui/EditorProjectProvider";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";

import {
	editorTestConfig,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";

export const failure = {
	type: "failure",
	error: {
		operation: "upsert-resource",
		message: "Music import failed.",
	},
} as const;
const projectFn = (projectId: string): ProjectPayloadSchema.Type => ({
	projectId,
	title: editorTestConfig.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	revision: 1,
	config: prepareGameConfigFn({
		...editorTestConfig,
		meta: {
			...editorTestConfig.meta,
			id: projectId,
		},
	}),
	resources: editorTestResources,
});
export const importedFn = (project: ProjectPayloadSchema.Type): ProjectPayloadSchema.Type => ({
	...project,
	revision: 2,
	updatedAtMs: 2,
	resources: [
		...project.resources,
		{
			uid: "bell",
			title: "Bell",
			type: "sfx",
			size: 10,
			version: "1",
		},
	],
});
export const mountFn = async (type: "music" | "sfx") => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	const projects = new Map([
		[
			"audio-import-one",
			projectFn("audio-import-one"),
		],
		[
			"audio-import-two",
			projectFn("audio-import-two"),
		],
	]);
	const releases = [
		...projects.values(),
	].map((project) => {
		const atom = EditorProjectAtom(project.projectId);
		const releaseFn = RendererAtomRegistry.mount(atom);
		RendererAtomRegistry.set(atom, {
			replacement: project,
		});
		return releaseFn;
	});
	const imports: Array<{
		readonly request: EditorProjectTransport.ImportResourcesRequest;
		readonly resolveFn: (
			result: EditorProjectTransport.Result<TestEditorProjectTransport.ImportResourcesResult>,
		) => void;
	}> = [];
	vi.stubGlobal("serakki", {
		file: {
			readPathFn: (file: File) => `/tmp/${file.name}`,
		},
		editor: {
			importResourcesFn: (request: EditorProjectTransport.ImportResourcesRequest) =>
				new Promise<
					EditorProjectTransport.Result<TestEditorProjectTransport.ImportResourcesResult>
				>((resolveFn) =>
					imports.push({
						request,
						resolveFn,
					}),
				),
			onProjectChangedFn: () => () => undefined,
		},
		editorMcp: {
			setProjectContextFn: async () => undefined,
			clearProjectContextFn: async () => undefined,
		},
	});
	let controller: useEditorAudioResourceManagerController.Output | undefined;
	const Library = ({ type }: { readonly type: "music" | "sfx" }) => {
		controller = useEditorAudioResourceManagerController({
			type,
		});
		return (
			<input
				type="file"
				ref={controller.filesInputRef}
				disabled={controller.importDisabled}
				onChange={controller.onFilesChangeFn}
			/>
		);
	};
	const rootRoute = createRootRoute();
	const projectRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: () => {
			const { projectId } = projectRoute.useParams();
			const project = projects.get(projectId);
			if (project === undefined) throw new Error("Missing test project.");
			return (
				<EditorProjectProvider loaded={project}>
					<ProjectResourceUrlProvider>
						<EditorShell>
							<Outlet />
						</EditorShell>
					</ProjectResourceUrlProvider>
				</EditorProjectProvider>
			);
		},
	});
	const music = createRoute({
		getParentRoute: () => projectRoute,
		path: "music",
	});
	const sfx = createRoute({
		getParentRoute: () => projectRoute,
		path: "sfx",
	});
	const musicIndex = createRoute({
		getParentRoute: () => music,
		path: "/",
		component: () => <Library type="music" />,
	});
	const sfxIndex = createRoute({
		getParentRoute: () => sfx,
		path: "/",
		component: () => <Library type="sfx" />,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			projectRoute.addChildren([
				music.addChildren([
					musicIndex,
				]),
				sfx.addChildren([
					sfxIndex,
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				`/desktop/studio/audio-import-one/${type}`,
			],
		}),
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	await act(async () =>
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<TranslationTestProvider>
					<EditorHostNavigationProvider
						value={{
							leaveFn: async () => undefined,
						}}
					>
						<HotkeysProvider>
							<RouterProvider router={router} />
						</HotkeysProvider>
					</EditorHostNavigationProvider>
				</TranslationTestProvider>
			</RegistryContext.Provider>,
		),
	);
	const readFn = () => {
		if (controller === undefined) throw new Error("Missing mounted library.");
		return controller;
	};
	const admission = RendererRuntime.runSync(ProjectWriteAdmission);
	const drainFn = () =>
		RendererRuntime.runPromise(admission.admitWriteFx("upsert-resource", Effect.void));
	return {
		imports,
		projects,
		readFn,
		navigateFn: (projectId: string) =>
			act(async () => {
				await router.navigate({
					to: sfx.fullPath,
					params: {
						projectId,
					},
				});
			}),
		importFn: () =>
			act(async () => {
				readFn().openFilesImportFn();
				const expectedCallCount = imports.length + 1;
				const input = host.querySelector("input");
				if (input === null) throw new Error("Missing import input.");
				Object.defineProperty(input, "files", {
					configurable: true,
					value: [
						new File(
							[
								"audio",
							],
							"audio.ogg",
						),
					],
				});
				input.dispatchEvent(
					new Event("change", {
						bubbles: true,
					}),
				);
				await vi.waitFor(() => expect(readFn().importPending).toBe(true));
				await vi.waitFor(() => expect(imports).toHaveLength(expectedCallCount));
			}),
		finishFn: (
			index: number,
			result: EditorProjectTransport.Result<TestEditorProjectTransport.ImportResourcesResult>,
		) =>
			act(async () => {
				const call = imports[index];
				if (call === undefined) throw new Error("Missing admitted native import.");
				call.resolveFn(result);
				await drainFn();
			}),
		cleanupFn: async () => {
			await act(async () => {
				for (const call of imports) call.resolveFn(failure);
				await drainFn();
				root.unmount();
			});
			for (const releaseFn of releases) releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
