// @vitest-environment jsdom
import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import { Effect, Layer } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectContext } from "~/authoring-session/ui/StudioProjectContext";
import { StudioShellNavigationContext } from "~/authoring-shell/ui/StudioShellNavigationContext";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { createStudioProjectSearchFx } from "~/project-search/fx/createStudioProjectSearchFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { StudioVisualOverview } from "~/resource-authoring/ui/StudioVisualOverview";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { UnavailableStudioProjectRepository } from "~test/support/createTestRendererRuntime";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() =>
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.succeed(ProjectRepository, UnavailableStudioProjectRepository),
		),
	),
);
afterAll(() => RendererRuntime.dispose());
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

const resource: ProjectResourceSchema.Type = {
	uid: "first",
	type: "image",
	title: "First image",
	size: 30,
	version: "1",
};
const mountFn = () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory(),
	});
	const config = prepareGameConfigFn(studioTestConfig);
	const navigation = {
		enabled: true,
		canNavigateFn: () => true,
	};
	const renderFn = (current: ProjectResourceSchema.Type, url?: MediaUrl) => {
		const project = {
			projectId: "visual-overview",
			title: "Visual overview",
			version: {
				major: 1,
				minor: 0,
			},
			createdAtMs: 1,
			updatedAtMs: 1,
			revision: 1,
			config,
			resources: [
				current,
			],
		};
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<RouterContextProvider router={router}>
					<StudioProjectContext.Provider
						value={{
							project,
							search: Effect.runSync(createStudioProjectSearchFx(project)),
						}}
					>
						<StudioShellNavigationContext.Provider value={navigation}>
							<TranslationTestProvider>
								<StudioVisualOverview
									dataUi="VisualOverview"
									detailsDataUi="VisualFacts"
									previewDataUi="VisualPreview"
									resource={current}
									url={url}
								/>
							</TranslationTestProvider>
						</StudioShellNavigationContext.Provider>
					</StudioProjectContext.Provider>
				</RouterContextProvider>
			</RegistryContext.Provider>,
		);
	};
	const imageFn = () => {
		const image = host.querySelector("img");
		if (image === null) throw new Error("Missing preview image.");
		return image;
	};
	return {
		host,
		renderFn,
		imageFn,
	};
};

it("releases a pending renewable load on resource replacement while metadata keeps that same load", async () => {
	const f = mountFn();
	const requestedFn = vi.fn();
	const interruptedFn = vi.fn();
	const source: MediaUrl = {
		key: "shared-image",
		useFx: (consumeFx) =>
			Effect.sync(requestedFn).pipe(
				Effect.andThen(consumeFx("https://cdn.test/shared.avif")),
				Effect.onInterrupt(() => Effect.sync(interruptedFn)),
			),
	};
	await act(async () => f.renderFn(resource, source));
	const image = f.imageFn();
	await act(async () =>
		f.renderFn(
			{
				...resource,
				title: "Renamed",
			},
			source,
		),
	);
	expect(f.imageFn()).toBe(image);
	expect(requestedFn).toHaveBeenCalledOnce();
	expect(interruptedFn).not.toHaveBeenCalled();
	await act(async () =>
		f.renderFn(
			{
				...resource,
				version: "2",
			},
			source,
		),
	);
	expect(f.imageFn()).not.toBe(image);
	expect(interruptedFn).toHaveBeenCalledOnce();
	expect(requestedFn).toHaveBeenCalledTimes(2);
});
