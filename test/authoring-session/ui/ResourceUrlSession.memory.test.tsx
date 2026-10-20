// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect, Exit, Layer, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { ProjectResourceUrlProvider } from "~/authoring-session/ui/ProjectResourceUrlProvider";
import { useResourceUrl } from "~/authoring-session/ui/useResourceUrl";
import { useResourceUrls } from "~/authoring-session/ui/useResourceUrls";
import { EditorProjectProvider } from "~/authoring-session/ui/EditorProjectProvider";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createMemoryProjectResourceUrlsFx } from "~/project-resource/fx/createMemoryProjectResourceUrlsFx";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import type { MemoryProjectResource } from "~/project-resource/type/MemoryProjectResource";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

let sources: ReadonlyArray<MemoryProjectResource> = [];
const readResourcesFn = vi.fn(() => sources);
const createObjectUrlFn = vi.fn(
	(resource: { readonly uid: string; readonly bytes: Uint8Array }) =>
		`blob:${resource.uid}:${resource.bytes[0]}`,
);
const revokeObjectUrlFn = vi.fn();
const urls = Effect.runSync(
	createMemoryProjectResourceUrlsFx({
		readResourcesFn,
		createObjectUrlFn,
		revokeObjectUrlFn,
	}),
);
const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
const scopes: Scope.Closeable[] = [];

beforeAll(() =>
	Effect.runSync(RendererRuntime.installFx(Layer.succeed(ProjectResourceUrls, urls))),
);
afterAll(() => RendererRuntime.dispose());
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const scope of scopes.splice(0)) await Effect.runPromise(Scope.close(scope, Exit.void));
	for (const registry of registries.splice(0)) registry.dispose();
	sources = [];
	readResourcesFn.mockClear();
	createObjectUrlFn.mockClear();
	revokeObjectUrlFn.mockClear();
});

const projectFn = (version = "1", extra = false): ProjectPayloadSchema.Type => ({
	projectId: "project-one",
	title: editorTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	revision: Number(version),
	config: prepareGameConfigFn(editorTestPayload.config),
	resources: [
		{
			uid: "hero",
			type: "image",
			version,
			title: "Hero",
			size: 1,
		},
		{
			uid: "overlay",
			type: "image",
			version: "1",
			title: "Overlay",
			size: 1,
		},
		{
			uid: "unused",
			type: "image",
			version: "1",
			title: "Unused",
			size: 1,
		},
		...(extra
			? [
					{
						uid: "added",
						type: "image" as const,
						version: "1",
						title: "Added",
						size: 1,
					},
				]
			: []),
	],
});
const admitFn = (project: ProjectPayloadSchema.Type) => {
	sources = project.resources.map((resource) => ({
		identity: {
			projectId: project.projectId,
			resourceUid: resource.uid,
			version: resource.version,
		},
		source: {
			resource: {
				uid: resource.uid,
				type: resource.type,
				bytes: Uint8Array.of(Number(resource.version)),
			},
		},
	}));
};
const resourceUids = [
	"hero",
	"overlay",
	"added",
];
const Probe = () => {
	const scalar = useResourceUrl("hero");
	const resources = useResourceUrls(resourceUids);
	return (
		<>
			<output data-kind="scalar">{typeof scalar === "string" ? scalar : scalar?.key}</output>
			<output data-kind="collection">
				{[
					...resources,
				]
					.map(([uid, url]) => `${uid}:${url}`)
					.join("|")}
			</output>
		</>
	);
};
const createViewFn = () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	const container = document.createElement("div");
	const root = createRoot(container);
	roots.push(root);
	const loaded = projectFn();
	admitFn(loaded);
	const view = (
		<RegistryContext.Provider value={registry}>
			<EditorProjectProvider loaded={loaded}>
				<ProjectResourceUrlProvider>
					<Probe />
				</ProjectResourceUrlProvider>
			</EditorProjectProvider>
		</RegistryContext.Provider>
	);
	return {
		root,
		registry,
		container,
		view,
	};
};

it("admits replacement and imported identities without retiring unchanged presentation or independent Board URLs", async () => {
	const { root, registry, container, view } = createViewFn();
	const boardScope = Effect.runSync(Scope.make());
	scopes.push(boardScope);
	const board = Effect.runSync(
		urls.openSessionFx.pipe(Effect.provideService(Scope.Scope, boardScope)),
	);
	const oldIdentity = {
		projectId: "project-one",
		resourceUid: "hero",
		version: "1",
	};
	expect(board.readUrlFn(oldIdentity)).toBe("blob:hero:1");
	await act(async () => root.render(view));
	expect(container.querySelector('[data-kind="scalar"]')?.textContent).toBe("blob:hero:1");
	expect(container.querySelector('[data-kind="collection"]')?.textContent).toBe(
		"hero:blob:hero:1|overlay:blob:overlay:1",
	);
	const replacement = projectFn("2", true);
	await act(async () => {
		admitFn(replacement);
		registry.set(EditorProjectAtom(replacement.projectId), {
			project: replacement,
		});
	});
	expect(container.querySelector('[data-kind="scalar"]')?.textContent).toBe("blob:hero:2");
	expect(container.querySelector('[data-kind="collection"]')?.textContent).toBe(
		"hero:blob:hero:2|overlay:blob:overlay:1|added:blob:added:1",
	);
	expect(createObjectUrlFn.mock.calls.map(([resource]) => resource.uid)).toEqual([
		"hero",
		"overlay",
		"hero",
		"added",
	]);
	expect(revokeObjectUrlFn).not.toHaveBeenCalled();
	expect(board.readUrlFn(oldIdentity)).toBe("blob:hero:1");
	await act(async () => root.render(null));
	expect(revokeObjectUrlFn.mock.calls.map(([url]) => url).sort()).toEqual([
		"blob:added:1",
		"blob:hero:2",
		"blob:overlay:1",
	]);
	expect(board.readUrlFn(oldIdentity)).toBe("blob:hero:1");
	await Effect.runPromise(Scope.close(boardScope, Exit.void));
	expect(revokeObjectUrlFn.mock.calls.filter(([url]) => url === "blob:hero:1")).toHaveLength(1);
});

it("acquires no URL session or binary body for an abandoned suspended presentation render", async () => {
	const { root, registry } = createViewFn();
	const pending = new Promise<void>(() => undefined);
	const Pending = () => {
		throw pending;
	};
	await act(async () =>
		root.render(
			<Suspense fallback={<p>Pending</p>}>
				<RegistryContext.Provider value={registry}>
					<EditorProjectProvider loaded={projectFn()}>
						<ProjectResourceUrlProvider>
							<Probe />
							<Pending />
						</ProjectResourceUrlProvider>
					</EditorProjectProvider>
				</RegistryContext.Provider>
			</Suspense>,
		),
	);
	expect(readResourcesFn).not.toHaveBeenCalled();
	expect(createObjectUrlFn).not.toHaveBeenCalled();
	await act(async () => root.render(null));
	expect(revokeObjectUrlFn).not.toHaveBeenCalled();
});
