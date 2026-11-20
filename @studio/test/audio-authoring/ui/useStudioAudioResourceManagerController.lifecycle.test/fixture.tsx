import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { TestStudioProjectTransport } from "~test/support/type/TestStudioProjectTransport";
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

import type { StudioProjectTransport } from "~studio/project-authoring/type/StudioProjectTransport";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useStudioAudioResourceManagerController } from "~studio/audio-authoring/ui/useStudioAudioResourceManagerController";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";

import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { ProjectResourceUrlProvider } from "~studio/authoring-session/ui/ProjectResourceUrlProvider";
import { StudioProjectProvider } from "~studio/authoring-session/ui/StudioProjectProvider";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";

import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";
const Uids = {
	bell: 6014,
};

export const failure = {
	type: "failure",
	error: {
		operation: "upsert-resource",
		message: "Music import failed.",
	},
} as const;
const projectFn = (projectId: string): ProjectPayloadSchema.Type => ({
	projectId,
	title: studioTestConfig.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	revision: 1,
	config: prepareGameConfigFn({
		...studioTestConfig,
		meta: {
			...studioTestConfig.meta,
			id: projectId,
		},
	}),
	resources: studioTestResources,
});
export const importedFn = (project: ProjectPayloadSchema.Type): ProjectPayloadSchema.Type => ({
	...project,
	revision: 2,
	updatedAtMs: 2,
	resources: [
		...project.resources,
		{
			uid: Uids.bell,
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
		const atom = StudioProjectAtom(project.projectId);
		const releaseFn = RendererAtomRegistry.mount(atom);
		RendererAtomRegistry.set(atom, {
			replacement: project,
		});
		return releaseFn;
	});
	const imports: Array<{
		readonly request: StudioProjectTransport.ImportResourcesRequest;
		readonly resolveFn: (
			result: StudioProjectTransport.Result<TestStudioProjectTransport.ImportResourcesResult>,
		) => void;
	}> = [];
	vi.stubGlobal("serakkiStudio", {
		file: {
			readPathFn: (file: File) => `/tmp/${file.name}`,
		},
		studio: {
			importResourcesFn: (request: StudioProjectTransport.ImportResourcesRequest) =>
				new Promise<
					StudioProjectTransport.Result<TestStudioProjectTransport.ImportResourcesResult>
				>((resolveFn) =>
					imports.push({
						request,
						resolveFn,
					}),
				),
			onProjectChangedFn: () => () => undefined,
		},
		studioMcp: {
			setProjectContextFn: async () => undefined,
			clearProjectContextFn: async () => undefined,
		},
	});
	let controller: useStudioAudioResourceManagerController.Output | undefined;
	const Library = ({ type }: { readonly type: "music" | "sfx" }) => {
		controller = useStudioAudioResourceManagerController({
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
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const projectRoute = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		component: () => {
			const { projectId } = projectRoute.useParams();
			const project = projects.get(projectId);
			if (project === undefined) throw new Error("Missing test project.");
			return (
				<StudioProjectProvider loaded={project}>
					<ProjectResourceUrlProvider>
						<StudioShell>
							<Outlet />
						</StudioShell>
					</ProjectResourceUrlProvider>
				</StudioProjectProvider>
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
			rootRouteApp.addChildren([
				projectRoute.addChildren([
					music.addChildren([
						musicIndex,
					]),
					sfx.addChildren([
						sfxIndex,
					]),
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				`/studio/audio-import-one/${type}`,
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
				<StudioHostNavigationProvider
					value={{
						leaveFn: async () => undefined,
					}}
				>
					<HotkeysProvider>
						<StudioEntryProvider value="/studio/$projectId">
							<RouterProvider router={router} />
						</StudioEntryProvider>
					</HotkeysProvider>
				</StudioHostNavigationProvider>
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
			result: StudioProjectTransport.Result<TestStudioProjectTransport.ImportResourcesResult>,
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
