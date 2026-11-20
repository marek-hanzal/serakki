import { resolvePath } from "@tanstack/react-router";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { Effect } from "effect";
import { StudioUnsavedChangesOwnerAtom } from "~studio/authoring-session/atom/StudioUnsavedChangesOwnerAtom";
import { createStudioUnsavedChangesOwnerFx } from "~studio/authoring-session/fx/createStudioUnsavedChangesOwnerFx";
import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, afterEach, beforeEach, vi } from "vitest";
import {
	routeParamFn,
	studioNotesTestState as state,
} from "~test/project-note/support/StudioNotesFixture";
import { createStudioProjectIdArtworkResourceUidDetailNotesViewFn } from "~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailNotesViewFn";
import { StudioProjectIdNotesView as GlobalNotes } from "~studio/studio-entry/ui/StudioProjectIdNotesView";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";
// Routed help has its own real-Router lifecycle proof; this fixture owns the domain state.
vi.mock("~studio/authoring-shell/ui/StudioPageHelp", () => ({
	StudioPageHelp: () => null,
}));

vi.mock("~studio/authoring-session/ui/useStudioProject", async () => {
	const { studioNotesTestProject } = await import(
		"~test/project-note/support/StudioNotesFixture"
	);
	return {
		useStudioProject: () => studioNotesTestProject,
	};
});
vi.mock("~studio/authoring-session/ui/useStudioProjectSearch", async () => {
	const { studioNotesTestProject } = await import(
		"~test/project-note/support/StudioNotesFixture"
	);
	return {
		useStudioProjectSearch: () => useTestStudioProjectSearch(studioNotesTestProject),
	};
});
vi.mock("~studio/project-note/atom/NoteCommandAtoms", async () => {
	const { StudioNotesTestCommandAtoms } = await import(
		"~test/project-note/support/StudioNotesFixture"
	);
	return {
		NoteCommandAtoms: StudioNotesTestCommandAtoms,
	};
});
vi.mock("~studio/authoring-session/ui/useResourceUrl", () => ({
	useResourceUrl: () => undefined,
}));
vi.mock("~studio/authoring-shell/ui/StudioHistoryBackButton", () => ({
	StudioHistoryBackButton: () => null,
}));
vi.mock("~/primitive/ui/Button", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("~/primitive/ui/Button")>()),
}));
vi.mock("~studio/studio-control/ui/ButtonLink", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("~studio/studio-control/ui/ButtonLink")>()),
	ButtonLink: ({
		children,
		params,
		search,
		to,
		from,
		...props
	}: {
		children: ReactNode;
		params: unknown;
		search: unknown;
		to: string;
		from?: string;
	} & Record<string, unknown>) =>
		createElement(
			"a",
			{
				...props,
				href: resolvePath(from ?? "/", to)
					.replace("$projectId", routeParamFn(params, "projectId"))
					.replace("$resourceUid", routeParamFn(params, "resourceUid")),
				"data-search": JSON.stringify(search),
			},
			children,
		),
}));
vi.mock("@tanstack/react-router", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("@tanstack/react-router")>()),
	getRouteApi: () => ({
		useParams: () => ({
			projectId: "project-one",
			resourceUid: 402,
		}),
		useSearch: () => ({
			filter: "unused",
			query: "asset",
		}),
	}),
	Link: ({ children }: { readonly children: ReactNode }) => createElement("a", {}, children),
}));
vi.mock("~/primitive/ui/Tooltip", () => ({
	Tooltip: ({ children }: { readonly children: ReactNode }) => children,
}));
vi.mock("motion/react", async () => import("~test/project-note/support/motionReactMock"));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const ArtworkNotesRoute = createStudioProjectIdArtworkResourceUidDetailNotesViewFn(
	"/_app/studio/$projectId/artwork/$resourceUid/detail/notes",
);

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: Array<AtomRegistry.AtomRegistry> = [];

beforeEach(() => {
	Object.defineProperty(window, "serakkiStudio", {
		configurable: true,
		value: {
			studio: {
				onProjectChangedFn: () => () => undefined,
			},
		},
	});
	state.createFailures = 0;
	state.listFailures = 0;
	state.beforeCreateFn = undefined;
	state.nextNote = 2;
	state.notes = [];
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	document.body.replaceChildren();
	Reflect.deleteProperty(window, "serakkiStudio");
	vi.restoreAllMocks();
});

export const renderNotes = async (global = false) => {
	const component = global ? GlobalNotes : ArtworkNotesRoute.component;
	if (component === undefined) throw new Error("Missing Notes route.");
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registry.set(
		StudioUnsavedChangesOwnerAtom,
		Effect.runSync(createStudioUnsavedChangesOwnerFx()),
	);
	registries.push(registry);
	await act(async () =>
		root.render(
			createElement(
				RegistryContext.Provider,
				{
					value: registry,
				},
				createElement(
					StudioEntryProvider,
					{
						value: "/studio/$projectId",
					},
					createElement(component),
				),
			),
		),
	);
	return container;
};

export const clickFn = async (element: Element | undefined | null) => {
	if (!(element instanceof HTMLElement)) throw new Error("Expected clickable control.");
	await act(async () => element.click());
};

export const setContentFn = async (container: HTMLElement, value: string) => {
	const textarea = container.querySelector("textarea");
	if (textarea === null) throw new Error("Expected composer.");
	await act(async () => {
		Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(
			textarea,
			value,
		);
		textarea.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
};

export const selectLinkFn = async (
	container: HTMLElement,
	kind: "Item" | "Resource",
	title: string,
) => {
	await clickFn(
		container.querySelector(
			`[data-ui="StudioNoteLinkPickers"] input[placeholder="${kind === "Item" ? "Choose an Item…" : "Search link resource…"}"]`,
		),
	);
	await clickFn(
		[
			...document.querySelectorAll('[data-ui="StudioSearchComboboxOption"]'),
		].find((option) => option.textContent?.includes(title)),
	);
};

export const createNoteFn = async (container: HTMLElement) =>
	clickFn(
		[
			...container.querySelectorAll("button"),
		].find((button) => button.textContent === "Create note"),
	);

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

// Routed action admission is covered by the lifecycle suite; this fixture owns draft/settlement behavior.
vi.mock("~studio/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => true,
	}),
}));
