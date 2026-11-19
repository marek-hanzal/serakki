import { resolvePath } from "@tanstack/react-router";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";

import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { Effect } from "effect";
import { StudioUnsavedChangesOwnerAtom } from "~studio/authoring-session/atom/StudioUnsavedChangesOwnerAtom";
import { createStudioUnsavedChangesOwnerFx } from "~studio/authoring-session/fx/createStudioUnsavedChangesOwnerFx";
import { act, createElement, type ReactNode } from "react";
import {
	routeParamFn,
	studioNotesTestState as state,
} from "~test/project-note/support/StudioNotesFixture";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
vi.mock("~studio/authoring-session/ui/useResourceUrl", () => ({
	useResourceUrl: () => undefined,
}));
vi.mock("@tanstack/react-router", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("@tanstack/react-router")>()),
	Link: ({
		children,
		params,
		to,
		from,
		...props
	}: {
		children: ReactNode;
		params: unknown;
		to: string;
		from?: string;
	} & Record<string, unknown>) =>
		createElement(
			"a",
			{
				...props,
				href: resolvePath(from ?? "/", to)
					.replace("$projectId", routeParamFn(params, "projectId"))
					.replace("$itemUid", routeParamFn(params, "itemUid"))
					.replace("$sectionId", routeParamFn(params, "sectionId")),
			},
			children,
		),
}));
vi.mock("~studio/project-note/atom/NoteCommandAtoms", async () => {
	const { StudioNotesTestCommandAtoms } = await import(
		"~test/project-note/support/StudioNotesFixture"
	);
	return {
		NoteCommandAtoms: StudioNotesTestCommandAtoms,
	};
});
vi.mock("~studio/authoring-shell/ui/StudioHistoryBackButton", () => ({
	StudioHistoryBackButton: () => null,
}));
vi.mock("~studio/ui/ui/Tooltip", () => ({
	Tooltip: ({
		children,
		content,
	}: {
		readonly children: React.ReactNode;
		readonly content: React.ReactNode;
	}) => (
		<span>
			{children}
			<span hidden>{content}</span>
		</span>
	),
}));
vi.mock("motion/react", async () => import("~test/ui/support/motionReactMock"));

import { StudioProjectIdNotesView as StudioNotes } from "~studio/studio-entry/ui/StudioProjectIdNotesView";

import { ProjectNotes } from "~studio/project-note/ui/ProjectNotes";
import { useProjectNotes } from "~studio/project-note/ui/useProjectNotes";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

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
	state.notes = [
		{
			noteId: 20001,
			projectId: "project-one",
			content: "Existing note",
			itemUids: [],
			resourceUids: [],
			createdAtMs: 1,
			updatedAtMs: 1,
		},
	];
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
	for (const registry of registries.splice(0)) registry.dispose();
	Reflect.deleteProperty(window, "serakkiStudio");
});

const ItemNotes = ({ itemUid }: { readonly itemUid: number }) => {
	const collection = useProjectNotes("project-one");
	return (
		<ProjectNotes
			defaultResourceUids={[]}
			collection={collection}
			notes={collection.notes.filter((note) => note.itemUids.includes(itemUid))}
			requiredCurrentItemUid={itemUid}
			defaultItemUids={[
				itemUid,
			]}
		/>
	);
};

const renderNotes = async (itemUid?: number) => {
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
				StudioEntryProvider,
				{
					value: "/desktop/studio/$projectId",
				},
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					itemUid === undefined
						? createElement(StudioNotes)
						: createElement(ItemNotes, {
								itemUid,
							}),
				),
			),
		),
	);
	return container;
};

const changeTextarea = async (textarea: HTMLTextAreaElement, value: string) => {
	await act(async () => {
		const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
		if (setter === undefined) throw new Error("Textarea value setter is unavailable.");
		setter.call(textarea, value);
		textarea.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
};

const click = async (element: Element | null) => {
	if (!(element instanceof HTMLElement)) throw new Error("Expected a clickable element.");
	await act(async () => element.click());
};

describe("StudioNotes", () => {
	it("creates from an item tab with its required UID and unlinks only that relationship", async () => {
		const container = await renderNotes(101);
		const requiredUnlink = container.querySelector<HTMLButtonElement>(
			'[data-ui="StudioNoteUnlinkItem"]',
		);
		expect(requiredUnlink?.disabled).toBe(true);
		const composer = container.querySelector<HTMLTextAreaElement>("textarea");
		if (composer === null) throw new Error("Missing composer.");
		await changeTextarea(composer, "Water design");
		await click(container.querySelector('[data-ui="StudioSearchComboboxInput"]'));
		await click(document.querySelector('[data-ui="StudioSearchComboboxOption"]'));
		await click(
			[
				...container.querySelectorAll("button"),
			].find((button) => button.textContent === "Create note") ?? null,
		);
		const created = state.notes[0];
		expect(created.itemUids).toEqual([
			101,
			102,
		]);
		expect(container.querySelectorAll('[data-ui="StudioNote"]')).toHaveLength(1);
		await click(
			container.querySelector('[data-ui="StudioNote"] [data-ui="StudioNoteUnlinkItem"]'),
		);
		expect(container.querySelector('[data-ui="StudioNote"]')).toBeNull();
		expect(state.notes[0]).toMatchObject({
			noteId: created.noteId,
			content: created.content,
			itemUids: [
				102,
			],
			createdAtMs: created.createdAtMs,
		});
		expect(state.notes[0].updatedAtMs).toBeGreaterThan(created.updatedAtMs);
	});
});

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
