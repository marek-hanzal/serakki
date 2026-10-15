import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
// @vitest-environment jsdom

import { act, createElement, useMemo, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
	ProjectResourceUrlProvider,
	useResourceUrl,
	useResourceUrls,
} from "~/authoring-session/ui/ResourceUrlSession";
import { Effect, Layer } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";

import { readProjectResourceUrlFn } from "~/project-resource/fn/readProjectResourceUrlFn";

const state = vi.hoisted(
	(): {
		projectId: string;
		resources: ProjectPayloadSchema.Type["resources"];
	} => ({
		projectId: "project-one",
		resources: [],
	}),
);

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => ({
		resources: state.resources,
		projectId: state.projectId,
	}),
}));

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

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
	state.resources = [];
	state.projectId = "project-one";
	vi.restoreAllMocks();
});

const UrlProbe = ({ resourceUid }: { readonly resourceUid: string }) =>
	createElement("output", null, useResourceUrl(resourceUid));

const UrlMapProbe = ({ resourceUids }: { readonly resourceUids: ReadonlyArray<string> }) => {
	const stableIds = useMemo(
		() => resourceUids,
		[
			resourceUids,
		],
	);
	return createElement(
		"output",
		null,
		[
			...useResourceUrls(stableIds).entries(),
		]
			.map(([id, url]) => `${id}:${url}`)
			.join("|"),
	);
};

const resourceFn = (uid: string, version = "1"): ProjectResourceSchema.Type => ({
	uid,
	title: uid,
	version,
	type: "artwork",
	size: 1024,
});
const urlFn = (resourceUid: string, version = "1", projectId = "project-one") =>
	readProjectResourceUrlFn({
		apiBaseUrl: "http://localhost/api",
		projectId,
		resourceUid,
		version,
	});

const mountFn = () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	return {
		container,
		renderFn: (resourceUids: ReadonlyArray<string>) =>
			root.render(
				createElement(
					ProjectResourceUrlProvider,
					null,
					...resourceUids.map((resourceUid) =>
						createElement(UrlProbe, {
							key: resourceUid,
							resourceUid,
						}),
					),
				),
			),
	};
};

describe("ProjectResourceUrlProvider", () => {
	it("shares browser-cache URLs across unmounts without loading or copying image bodies", async () => {
		const createObjectUrl = vi.spyOn(URL, "createObjectURL");
		const fetchFn = vi.spyOn(globalThis, "fetch");
		state.resources = [
			resourceFn("hero"),
			resourceFn("unused"),
		];
		const { container, renderFn } = mountFn();
		await act(async () =>
			renderFn([
				"hero",
			]),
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
			renderFn([
				"hero",
			]),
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

	it("invalidates only a replaced asset and clears removed resources from mounted consumers", async () => {
		const { container, renderFn } = mountFn();
		state.resources = [
			resourceFn("hero"),
			resourceFn("overlay"),
		];
		await act(async () =>
			renderFn([
				"hero",
				"overlay",
			]),
		);
		expect(container.textContent).toBe(urlFn("hero") + urlFn("overlay"));
		state.resources = [
			resourceFn("hero", "2"),
			resourceFn("overlay"),
		];
		await act(async () =>
			renderFn([
				"hero",
				"overlay",
			]),
		);
		expect(container.textContent).toBe(urlFn("hero", "2") + urlFn("overlay"));
		state.resources = [
			resourceFn("overlay"),
		];
		await act(async () =>
			renderFn([
				"hero",
				"overlay",
			]),
		);
		expect(container.textContent).toBe(urlFn("overlay"));
	});

	it("resolves only requested metadata and never reuses another project's asset identity", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const resourceUids = [
			"hero",
			"overlay",
			"missing",
		];
		state.resources = [
			resourceFn("hero"),
			resourceFn("overlay"),
			resourceFn("unused"),
		];
		const renderFn = () =>
			root.render(
				createElement(
					ProjectResourceUrlProvider,
					null,
					createElement(UrlMapProbe, {
						resourceUids,
					}),
				),
			);
		await act(async () => renderFn());
		expect(container.textContent).toBe(`hero:${urlFn("hero")}|overlay:${urlFn("overlay")}`);
		state.projectId = "project-two";
		await act(async () => renderFn());
		expect(container.textContent).toBe(
			`hero:${urlFn("hero", "1", "project-two")}|overlay:${urlFn("overlay", "1", "project-two")}`,
		);
	});
});

it("opens URL leases only for committed effects and reacquires after StrictMode replay", async () => {
	state.resources = [
		resourceFn("hero"),
	];
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	await act(async () =>
		root.render(
			createElement(
				StrictMode,
				null,
				createElement(
					ProjectResourceUrlProvider,
					null,
					createElement(UrlProbe, {
						resourceUid: "hero",
					}),
				),
			),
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
