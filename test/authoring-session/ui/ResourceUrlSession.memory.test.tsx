// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect, Exit, Fiber, Layer, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { ProjectResourceUrlProvider } from "~/authoring-session/ui/ProjectResourceUrlProvider";
import { useResourceUrl } from "~/authoring-session/ui/useResourceUrl";
import { useResourceUrls } from "~/authoring-session/ui/useResourceUrls";
import { StudioProjectProvider } from "~/authoring-session/ui/StudioProjectProvider";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createMemoryProjectResourceUrlsFx } from "~/project-resource/fx/createMemoryProjectResourceUrlsFx";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import type { MemoryProjectResource } from "~/project-resource/type/MemoryProjectResource";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

let sources: ReadonlyArray<MemoryProjectResource> = [];
const captureSourcesFn = vi.fn((admittedProjectId: string): MemoryProjectResource.ReadSourceFn => {
	const captured = sources;
	return ({ projectId, resourceUid, version, body }) => {
		if (projectId !== admittedProjectId) return undefined;
		const entry = captured.find(
			({ identity }) =>
				identity.projectId === projectId && identity.resourceUid === resourceUid,
		);
		const capturedVersion = body === "pack" ? entry?.packVersion : entry?.identity.version;
		if (capturedVersion !== version) return undefined;
		const source = body === "pack" ? entry?.pack : entry?.source;
		return source !== undefined && "resource" in source
			? {
					readResourceFn: () => ({
						...source.resource,
						bytes: new Uint8Array(source.resource.bytes),
					}),
				}
			: source;
	};
});
const createObjectUrlFn = vi.fn(
	(resource: { readonly uid: string; readonly bytes: Uint8Array }) =>
		`blob:${resource.uid}:${resource.bytes[0]}`,
);
const revokeObjectUrlFn = vi.fn();
const urls = Effect.runSync(
	createMemoryProjectResourceUrlsFx({
		captureSourcesFn,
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
	captureSourcesFn.mockClear();
	createObjectUrlFn.mockClear();
	revokeObjectUrlFn.mockClear();
});

const projectFn = (version = "1", extra = false, packVersion = "1"): ProjectPayloadSchema.Type => ({
	projectId: "project-one",
	title: studioTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	revision: Number(version),
	config: prepareGameConfigFn(studioTestPayload.config),
	resources: [
		{
			uid: "hero",
			type: "image",
			version,
			title: "Hero",
			size: 1,
			pack: {
				size: 1,
				version: packVersion,
			},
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
		packVersion: resource.pack?.version,
		pack:
			resource.pack === undefined
				? undefined
				: {
						resource: {
							uid: resource.uid,
							type: resource.type,
							bytes: Uint8Array.of(Number(resource.pack.version) + 10),
						},
					},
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
	const pack = useResourceUrl("hero", "pack");
	const resources = useResourceUrls(resourceUids);
	return (
		<>
			{scalar === undefined ? null : (
				<MediaImage
					data-kind="scalar"
					src={scalar}
				/>
			)}
			{pack === undefined ? null : (
				<MediaImage
					data-kind="pack"
					src={pack}
				/>
			)}
			{Array.from(resources, ([uid, url]) => (
				<MediaImage
					key={uid}
					data-collection={uid}
					src={url}
				/>
			))}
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
			<StudioProjectProvider loaded={loaded}>
				<ProjectResourceUrlProvider>
					<Probe />
				</ProjectResourceUrlProvider>
			</StudioProjectProvider>
		</RegistryContext.Provider>
	);
	return {
		root,
		registry,
		container,
		view,
	};
};

it("retires replaced DOM URLs while preserving unchanged presentation and an independent Board load", async () => {
	const { root, registry, container, view } = createViewFn();
	const boardScope = Effect.runSync(Scope.make());
	scopes.push(boardScope);
	const board = Effect.runSync(
		urls.openSessionFx("project-one").pipe(Effect.provideService(Scope.Scope, boardScope)),
	);
	const oldIdentity = {
		projectId: "project-one",
		resourceUid: "hero",
		version: "1",
	};
	const boardLoad = Effect.runFork(
		useMediaUrlFx(board.readUrlFn(oldIdentity), () => Effect.never),
	);
	const srcFn = (selector: string) => container.querySelector(selector)?.getAttribute("src");
	try {
		await act(async () => root.render(view));
		expect(srcFn('[data-kind="scalar"]')).toBe("blob:hero:1");
		expect(srcFn('[data-collection="hero"]')).toBe("blob:hero:1");
		expect(srcFn('[data-collection="overlay"]')).toBe("blob:overlay:1");
		expect(srcFn('[data-kind="pack"]')).toBe("blob:hero:11");
		await act(async () => {
			for (const image of container.querySelectorAll("img")) {
				image.dispatchEvent(new Event("load"));
			}
		});
		expect(revokeObjectUrlFn).not.toHaveBeenCalled();
		const optimized = projectFn("1", false, "20");
		await act(async () => {
			admitFn(optimized);
			registry.set(StudioProjectAtom(optimized.projectId), {
				project: optimized,
			});
		});
		expect(srcFn('[data-kind="scalar"]')).toBe("blob:hero:1");
		expect(srcFn('[data-kind="pack"]')).toBe("blob:hero:30");
		expect(revokeObjectUrlFn).toHaveBeenCalledExactlyOnceWith("blob:hero:11");
		const replacement = projectFn("2", true, "21");
		await act(async () => {
			admitFn(replacement);
			registry.set(StudioProjectAtom(replacement.projectId), {
				project: replacement,
			});
		});
		expect(srcFn('[data-kind="scalar"]')).toBe("blob:hero:2");
		expect(srcFn('[data-kind="pack"]')).toBe("blob:hero:31");
		expect(srcFn('[data-collection="hero"]')).toBe("blob:hero:2");
		expect(srcFn('[data-collection="overlay"]')).toBe("blob:overlay:1");
		expect(srcFn('[data-collection="added"]')).toBe("blob:added:1");
		expect(
			createObjectUrlFn.mock.calls.map(([{ uid, bytes }]) => `${uid}:${bytes[0]}`).sort(),
		).toEqual([
			"added:1",
			"hero:1",
			"hero:11",
			"hero:2",
			"hero:30",
			"hero:31",
			"overlay:1",
		]);
		expect(revokeObjectUrlFn.mock.calls).toEqual([
			[
				"blob:hero:11",
			],
			[
				"blob:hero:30",
			],
		]);
		await act(async () => root.render(null));
		expect(revokeObjectUrlFn.mock.calls.map(([url]) => url).sort()).toEqual([
			"blob:added:1",
			"blob:hero:11",
			"blob:hero:2",
			"blob:hero:30",
			"blob:hero:31",
			"blob:overlay:1",
		]);
		await Effect.runPromise(Scope.close(boardScope, Exit.void));
		expect(revokeObjectUrlFn.mock.calls.some(([url]) => url === "blob:hero:1")).toBe(false);
	} finally {
		await Effect.runPromise(Fiber.interrupt(boardLoad));
	}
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
					<StudioProjectProvider loaded={projectFn()}>
						<ProjectResourceUrlProvider>
							<Probe />
							<Pending />
						</ProjectResourceUrlProvider>
					</StudioProjectProvider>
				</RegistryContext.Provider>
			</Suspense>,
		),
	);
	expect(captureSourcesFn).not.toHaveBeenCalled();
	expect(createObjectUrlFn).not.toHaveBeenCalled();
	await act(async () => root.render(null));
	expect(revokeObjectUrlFn).not.toHaveBeenCalled();
});
