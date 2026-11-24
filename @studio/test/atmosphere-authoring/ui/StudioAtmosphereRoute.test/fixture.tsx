import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
	useParams,
} from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, vi } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { DefaultAtmosphereLighting } from "~studio/atmosphere-authoring/constant/DefaultAtmosphereLighting";
import { AtmosphereDetailSearchSchema } from "~studio/atmosphere-authoring/schema/AtmosphereDetailSearchSchema";
import { AtmosphereFormSearchSchema } from "~studio/atmosphere-authoring/schema/AtmosphereFormSearchSchema";
import { StudioAtmosphereRoute } from "~studio/atmosphere-authoring/ui/StudioAtmosphereRoute";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioHostNavigationContext } from "~studio/authoring-shell/ui/StudioHostNavigationContext";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { releaseCurrentStudioBoardGameFx } from "~studio/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
import {
	StudioTestUids,
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

const useFixtureProject = () => {
	const { projectId } = useParams({
		strict: false,
	});
	if (projectId === undefined) throw new Error("Missing project identity.");
	return useAtomValue(StudioProjectAtom(projectId));
};
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => useFixtureProject(),
}));
vi.mock("~studio/authoring-session/ui/useStudioProjectSearch", () => ({
	useStudioProjectSearch: () => useTestStudioProjectSearch(useFixtureProject()),
}));
vi.mock("~studio/atmosphere-authoring/ui/AtmospherePreview", () => ({
	AtmospherePreview: () => null,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

/** The Studio test project whose one Atmosphere carries the default daily phases. */
export const createFixtureFn = async (initialPath: string) => {
	const config = prepareGameConfigFn(studioTestPayload.config);
	const atom = StudioProjectAtom("view-a");
	const releaseFn = RendererAtomRegistry.mount(atom);
	RendererAtomRegistry.set(atom, {
		replacement: {
			projectId: "view-a",
			version: {
				major: 1,
				minor: 0,
			},
			createdAtMs: 1,
			updatedAtMs: 1,
			revision: 1,
			config: {
				...config,
				atmospheres: config.atmospheres.map((atmosphere) =>
					atmosphere.uid === StudioTestUids.atmosphere
						? {
								...atmosphere,
								lighting: DefaultAtmosphereLighting,
							}
						: atmosphere,
				),
			},
			resources: studioTestResources,
		},
	});
	vi.stubGlobal("serakkiStudio", {
		lifecycle: {
			readSimulationPauseFn: async () => ({
				revision: 0,
				paused: false,
			}),
			onSimulationPauseFn: () => () => undefined,
		},
		studio: {
			awaitIdleFn: async () => ({
				type: "success",
				value: undefined,
			}),
			onProjectChangedFn: () => () => undefined,
		},
	});
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	const rootRoute = createRootRoute();
	const app = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studio = createRoute({
		getParentRoute: () => app,
		path: "/studio/$projectId",
		component: () => (
			<StudioShell>
				<Outlet />
			</StudioShell>
		),
	});
	const atmosphere = createRoute({
		getParentRoute: () => studio,
		path: "atmospheres/$atmosphereUid",
		params: {
			parse: ({ atmosphereUid }) => ({
				atmosphereUid: IdKeySchema.parse(atmosphereUid),
			}),
			stringify: ({ atmosphereUid }) => ({
				atmosphereUid: String(atmosphereUid),
			}),
		},
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			app.addChildren([
				studio.addChildren([
					createRoute({
						getParentRoute: () => studio,
						path: "atmospheres",
						component: () => null,
					}),
					atmosphere.addChildren([
						createRoute({
							getParentRoute: () => atmosphere,
							path: "form",
							validateSearch: AtmosphereFormSearchSchema,
							component: () => <StudioAtmosphereRoute mode="form" />,
						}),
						createRoute({
							getParentRoute: () => atmosphere,
							path: "detail",
							validateSearch: AtmosphereDetailSearchSchema,
							component: () => <StudioAtmosphereRoute mode="detail" />,
						}),
					]),
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				initialPath,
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
				<StudioHostNavigationContext
					value={{
						leaveFn: async () => undefined,
					}}
				>
					<HotkeysProvider>
						<RouterProvider router={router} />
					</HotkeysProvider>
				</StudioHostNavigationContext>
			</RegistryContext.Provider>,
		),
	);
	const queryFn = (selector: string) => host.querySelector<HTMLElement>(selector);
	return {
		router,
		queryFn,
		clickFn: (action: string) =>
			act(async () => {
				const button = queryFn(`[data-action="${action}"]`);
				if (button === null) throw new Error(`Missing ${action} control.`);
				button.click();
			}),
		/** Types into the input of the field labelled `label` and commits it on blur. */
		commitFieldFn: async (label: string, text: string) => {
			const input = Array.from(host.querySelectorAll("label"))
				.find((field) => field.textContent?.startsWith(label))
				?.querySelector("input");
			const setValueFn = Object.getOwnPropertyDescriptor(
				HTMLInputElement.prototype,
				"value",
			)?.set;
			if (input == null || setValueFn === undefined) throw new Error(`Missing ${label}.`);
			await act(async () => input.focus());
			await act(async () => {
				setValueFn.call(input, text);
				input.dispatchEvent(
					new Event("input", {
						bubbles: true,
					}),
				);
			});
			await act(async () => input.blur());
		},
		navigateFn: (href: string) =>
			act(async () => {
				await router.navigate({
					href,
				});
			}),
		/** Lets the View consume its reveal, which waits one animation frame. */
		nextFrameFn: () =>
			act(
				() =>
					new Promise<void>((resolve) =>
						requestAnimationFrame(() => {
							resolve();
						}),
					),
			),
		closeFn: async () => {
			await act(async () => root.unmount());
			await RendererRuntime.runPromise(releaseCurrentStudioBoardGameFx);
			releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
