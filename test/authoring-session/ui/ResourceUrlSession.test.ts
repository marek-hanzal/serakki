// @vitest-environment jsdom

import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ProjectResourceUrlProvider } from "~/authoring-session/ui/ProjectResourceUrlProvider";
import { useResourceUrl } from "~/authoring-session/ui/useResourceUrl";
import { useResourceUrls } from "~/authoring-session/ui/useResourceUrls";
import { EditorProjectProvider } from "~/authoring-session/ui/EditorProjectProvider";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import { readProjectResourceUrlFn } from "~/project-resource/fn/readProjectResourceUrlFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const leases: Array<{
	closed: boolean;
}> = [];
const identities: ProjectResourceUrls.Identity[] = [];
const nativeUrls = Effect.runSync(
	createHttpProjectResourceUrlsFx({
		baseUrl: "http://localhost/api",
	}),
);
const resourceUrls: ProjectResourceUrls = {
	openSessionFx: Effect.acquireRelease(
		Effect.sync(() => {
			const lease = {
				closed: false,
			};
			leases.push(lease);
			return lease;
		}),
		(lease) =>
			Effect.sync(() => {
				lease.closed = true;
			}),
	).pipe(
		Effect.flatMap((lease) =>
			nativeUrls.openSessionFx.pipe(
				Effect.map((session) => ({
					readUrlFn: (identity: ProjectResourceUrls.Identity) => {
						if (lease.closed) throw new Error("URL lease is closed.");
						identities.push(identity);
						return session.readUrlFn(identity);
					},
				})),
			),
		),
	),
};
beforeAll(() =>
	Effect.runSync(RendererRuntime.installFx(Layer.succeed(ProjectResourceUrls, resourceUrls))),
);
afterAll(() => RendererRuntime.dispose());
beforeEach(() => {
	leases.length = 0;
	identities.length = 0;
});

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

const UrlProbe = ({ resourceUid }: { readonly resourceUid: string }) => {
	const url = useResourceUrl(resourceUid);
	return createElement("output", null, url === undefined ? undefined : readMediaUrlKeyFn(url));
};
const UrlMapProbe = ({ resourceUids }: { readonly resourceUids: ReadonlyArray<string> }) =>
	createElement(
		"output",
		null,
		[
			...useResourceUrls(resourceUids),
		]
			.map(([id, url]) => `${id}:${url}`)
			.join("|"),
	);
const resourceFn = (uid: string, version = "1"): ProjectResourceSchema.Type => ({
	uid,
	title: uid,
	version,
	type: "artwork",
	size: 1024,
});
const projectFn = (
	resources: ProjectPayloadSchema.Type["resources"],
	projectId = "project-one",
): ProjectPayloadSchema.Type => ({
	projectId,
	title: projectId,
	revision: 1,
	createdAtMs: 1,
	updatedAtMs: 1,
	version: {
		major: 1,
		minor: 0,
	},
	config: prepareGameConfigFn(editorTestConfig),
	resources,
});
const urlFn = (resourceUid: string, version = "1", projectId = "project-one") =>
	readProjectResourceUrlFn({
		apiBaseUrl: "http://localhost/api",
		projectId,
		resourceUid,
		version,
	});
const probesFn = (resourceUids: ReadonlyArray<string>) =>
	resourceUids.map((resourceUid) =>
		createElement(UrlProbe, {
			key: resourceUid,
			resourceUid,
		}),
	);

const mountFn = (loaded: ProjectPayloadSchema.Type) => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const contentFn = (children: ReactNode, project: ProjectPayloadSchema.Type) =>
		createElement(
			RegistryContext.Provider,
			{
				value: registry,
			},
			createElement(
				EditorProjectProvider,
				{
					loaded: project,
				},
				createElement(ProjectResourceUrlProvider, null, children),
			),
		);
	return {
		container,
		root,
		renderFn: (children: ReactNode, project = loaded, strict = false) =>
			root.render(
				strict
					? createElement(StrictMode, null, contentFn(children, project))
					: contentFn(children, project),
			),
		publishFn: (project: ProjectPayloadSchema.Type) =>
			registry.set(EditorProjectAtom(project.projectId), {
				project,
			}),
	};
};

describe("ProjectResourceUrlProvider", () => {
	it("shares browser-cache URLs across unmounts without loading or copying image bodies", async () => {
		const createObjectUrl = vi.spyOn(URL, "createObjectURL");
		const fetchFn = vi.spyOn(globalThis, "fetch");
		const { container, renderFn } = mountFn(
			projectFn([
				resourceFn("hero"),
				resourceFn("unused"),
			]),
		);
		await act(async () =>
			renderFn(
				probesFn([
					"hero",
				]),
			),
		);
		const firstUrl = container.textContent;
		expect(firstUrl).toBe(urlFn("hero"));
		expect(identities.map((identity) => identity.resourceUid)).toEqual([
			"hero",
		]);
		expect(leases).toEqual([
			{
				closed: false,
			},
		]);
		await act(async () => renderFn([]));
		await act(async () =>
			renderFn(
				probesFn([
					"hero",
				]),
			),
		);
		expect(container.textContent).toBe(firstUrl);
		expect(leases).toEqual([
			{
				closed: false,
			},
		]);
		expect(createObjectUrl).not.toHaveBeenCalled();
		expect(fetchFn).not.toHaveBeenCalled();
	});

	it("invalidates only a replaced asset and clears removed resources without a parent rerender", async () => {
		const { container, renderFn, publishFn } = mountFn(
			projectFn([
				resourceFn("hero"),
				resourceFn("overlay"),
			]),
		);
		await act(async () =>
			renderFn(
				probesFn([
					"hero",
					"overlay",
				]),
			),
		);
		expect(container.textContent).toBe(urlFn("hero") + urlFn("overlay"));
		await act(async () =>
			publishFn(
				projectFn([
					resourceFn("hero", "2"),
					resourceFn("overlay"),
				]),
			),
		);
		expect(container.textContent).toBe(urlFn("hero", "2") + urlFn("overlay"));
		expect(identities.map(({ resourceUid, version }) => `${resourceUid}:${version}`)).toEqual([
			"hero:1",
			"overlay:1",
			"hero:2",
		]);
		await act(async () =>
			publishFn(
				projectFn([
					resourceFn("overlay"),
				]),
			),
		);
		expect(container.textContent).toBe(urlFn("overlay"));
	});

	it("resolves only requested metadata and never reuses another project's asset identity", async () => {
		const resources = [
			resourceFn("hero"),
			resourceFn("overlay"),
			resourceFn("unused"),
		];
		const { container, renderFn } = mountFn(projectFn(resources));
		const probe = createElement(UrlMapProbe, {
			resourceUids: [
				"hero",
				"overlay",
				"missing",
			],
		});
		await act(async () => renderFn(probe));
		expect(container.textContent).toBe(`hero:${urlFn("hero")}|overlay:${urlFn("overlay")}`);
		await act(async () => renderFn(probe, projectFn(resources, "project-two")));
		expect(container.textContent).toBe(
			`hero:${urlFn("hero", "1", "project-two")}|overlay:${urlFn("overlay", "1", "project-two")}`,
		);
	});

	it("does not return the previous consumer identity during a UID change render", async () => {
		const { renderFn } = mountFn(
			projectFn([
				resourceFn("hero"),
				resourceFn("overlay"),
			]),
		);
		const seen: Array<MediaUrl | undefined> = [];
		const Probe = ({ uid }: { readonly uid: string | undefined }) => {
			const url = useResourceUrl(uid);
			seen.push(url);
			return createElement(
				"output",
				null,
				url === undefined ? undefined : readMediaUrlKeyFn(url),
			);
		};
		await act(async () =>
			renderFn(
				createElement(Probe, {
					uid: "hero",
				}),
			),
		);
		expect(seen.at(-1)).toBe(urlFn("hero"));
		seen.length = 0;
		await act(async () =>
			renderFn(
				createElement(Probe, {
					uid: "overlay",
				}),
			),
		);
		expect(seen[0]).toBeUndefined();
		expect(seen.at(-1)).toBe(urlFn("overlay"));
		seen.length = 0;
		await act(async () =>
			renderFn(
				createElement(Probe, {
					uid: undefined,
				}),
			),
		);
		expect(seen[0]).toBeUndefined();
	});

	it("keeps a requested map snapshot stable when another consumer's URL changes", async () => {
		const { renderFn, publishFn } = mountFn(
			projectFn([
				resourceFn("hero"),
				resourceFn("overlay"),
			]),
		);
		const requestedIds = [
			"overlay",
		];
		const seen: ReadonlyMap<string, MediaUrl>[] = [];
		const Probe = () => {
			seen.push(useResourceUrls(requestedIds));
			return null;
		};
		const children = [
			createElement(Probe, {
				key: "map",
			}),
			createElement(UrlProbe, {
				key: "hero",
				resourceUid: "hero",
			}),
		];
		await act(async () => renderFn(children));
		const initial = seen.at(-1);
		await act(async () =>
			publishFn(
				projectFn([
					resourceFn("hero", "2"),
					resourceFn("overlay"),
				]),
			),
		);
		await act(async () => renderFn(children));
		expect(seen.at(-1)).toBe(initial);
	});
});

it("opens URL leases only for committed effects and reacquires after StrictMode replay", async () => {
	const { container, root, renderFn } = mountFn(
		projectFn([
			resourceFn("hero"),
		]),
	);
	await act(async () =>
		renderFn(
			createElement(UrlProbe, {
				resourceUid: "hero",
			}),
			undefined,
			true,
		),
	);
	expect(container.textContent).toBe(urlFn("hero"));
	expect(leases.map((lease) => lease.closed)).toEqual([
		true,
		false,
	]);
	await act(async () => root.unmount());
	roots.splice(roots.indexOf(root), 1);
	expect(leases.every((lease) => lease.closed)).toBe(true);
});
