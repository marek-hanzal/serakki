// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import { act, useMemo } from "react";
import { Effect } from "effect";
import { createEditorProjectSearchFx } from "~/project-search/fx/createEditorProjectSearchFx";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";
import type { ArtworkCatalogFilterSchema } from "~/artwork-authoring/schema/ArtworkCatalogFilterSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import * as usageModule from "~/game-config-resource/fn/readGameResourceUsagesFn";
import * as searchModule from "~/fuzzy-search/fn/createFuzzySearchFn";
import { projectFn, resourceFn } from "./useEditorArtworkLibrary.test/fixtures";

const state = vi.hoisted(() => {
	let project:
		| Pick<ProjectPayloadSchema.Type, "projectId" | "revision" | "config" | "resources">
		| undefined;
	const notes: NoteSchema.Type[] = [];
	return {
		project,
		notes,
		loading: false,
	};
});
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => state.project,
}));
vi.mock("~/authoring-session/ui/useEditorProjectSearch", () => ({
	useEditorProjectSearch: () =>
		useMemo(() => {
			if (state.project === undefined) throw new Error("Missing test project.");
			return Effect.runSync(createEditorProjectSearchFx(state.project));
		}, [
			state.project,
		]),
}));
vi.mock("~/project-note/ui/useProjectNotes", () => ({
	useProjectNotes: () => ({
		notes: state.notes,
		loading: state.loading,
	}),
}));

import { useEditorArtworkLibrary } from "~/artwork-authoring/ui/useEditorArtworkLibrary";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let root: ReturnType<typeof createRoot> | undefined;
let library: ReturnType<typeof useEditorArtworkLibrary> | undefined;

const Probe = ({
	query,
	filter = "with-note",
}: {
	query: string;
	filter?: ArtworkCatalogFilterSchema.Type;
}) => {
	library = useEditorArtworkLibrary({
		filter,
		query,
	});
	return null;
};
const renderFn = async (filter: ArtworkCatalogFilterSchema.Type, query = "") => {
	if (root === undefined) {
		const container = document.createElement("div");
		document.body.append(container);
		root = createRoot(container);
	}
	await act(async () =>
		root?.render(
			<Probe
				query={query}
				filter={filter}
			/>,
		),
	);
};
afterEach(async () => {
	await act(async () => root?.unmount());
	root = undefined;
	library = undefined;
	state.notes = [];
	state.loading = false;
	document.body.replaceChildren();
});

it("filters by live resource note links rather than matching item links and preserves search", async () => {
	state.project = {
		projectId: "sample",
		revision: 1,
		config: prepareGameConfigFn(editorTestConfig),
		resources: [
			"forge",
			"forge-overlay",
			"item-only",
		].map((uid) => ({
			uid,
			title: uid,
			type: "artwork",
			size: 0,
			version: "1",
		})),
	} satisfies Pick<ProjectPayloadSchema.Type, "projectId" | "revision" | "config" | "resources">;
	state.notes = [];
	state.loading = true;
	const container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
	await act(async () => root?.render(<Probe query="" />));
	expect(library?.notesLoading).toBe(true);
	state.notes = [
		{
			noteId: "note",
			projectId: "sample",
			content: "Refine the artwork",
			resourceUids: [
				"forge",
				"forge-overlay",
			],
			itemUids: [
				"item-only",
			],
			createdAtMs: 0,
			updatedAtMs: 0,
		},
	];
	state.loading = false;
	await act(async () => root?.render(<Probe query="" />));
	expect(library?.resources.map(({ uid }) => uid)).toEqual([
		"forge",
		"forge-overlay",
	]);
	expect(library?.notesLoading).toBe(false);
	await act(async () => root?.render(<Probe query="forge-overlay" />));
	expect(library?.resources[0]?.uid).toBe("forge-overlay");
	state.notes = [
		{
			...state.notes[0]!,
			resourceUids: [
				"item-only",
			],
		},
	];
	await act(async () => root?.render(<Probe query="" />));
	expect(library?.resources.map(({ uid }) => uid)).toEqual([
		"item-only",
	]);
});

it("refreshes the searchable corpus after resource import, rename, replacement and deletion", async () => {
	const project = projectFn();
	state.project = project;
	await renderFn("all", "Azure waterfall");
	expect(library?.resources.map(({ uid }) => uid)).toEqual([
		"art-water",
	]);

	const renamed = resourceFn("art-water", "Volcanic caldera");
	state.project = {
		...project,
		resources: project.resources.map((resource) =>
			resource.uid === renamed.uid ? renamed : resource,
		),
	};
	await renderFn("all", "Azure waterfall");
	expect(library?.resources).toEqual([]);
	await renderFn("all", "Volcanic caldera");
	expect(library?.resources).toEqual([
		renamed,
	]);

	const imported = resourceFn("art-waterfall", "Azure waterfall");
	state.project = {
		...project,
		resources: [
			...project.resources,
			imported,
		],
	};
	await renderFn("all", "art-waterfall");
	expect(library?.resources[0]).toBe(imported);
	const replacement = {
		...imported,
		version: "2",
		size: 27,
	};
	state.project = {
		...project,
		resources: [
			replacement,
		],
	};
	await renderFn("all", "art-waterfall");
	expect(library?.resources).toEqual([
		replacement,
	]);
	expect(library?.resources[0]).toBe(replacement);

	state.project = {
		...project,
		resources: [
			resourceFn("hero", "Hero portrait", "image"),
		],
	};
	await renderFn("all", "art-waterfall");
	expect(library?.resources).toEqual([]);
	expect(library?.empty).toBe(true);
});

it("invalidates usage for same-revision config replacement and does not mix it with Notes filters", async () => {
	const project = projectFn();
	state.project = project;
	await renderFn("unused");
	expect(library?.resources.map(({ uid }) => uid)).toEqual([
		"art-spare",
	]);
	const canonical = serializeGameConfigFn(project.config);
	canonical.items.water!.artwork.default = [
		"art-spare",
	];
	const changed = {
		...project,
		config: prepareGameConfigFn(GameConfigSchema.parse(canonical)),
	};
	state.project = changed;
	await renderFn("unused");
	expect(library?.resources.map(({ uid }) => uid)).toEqual([
		"art-water",
	]);

	state.notes = [
		{
			noteId: "note",
			projectId: project.projectId,
			content: "Art notes",
			resourceUids: [
				"art-line",
			],
			itemUids: [],
			createdAtMs: 1,
			updatedAtMs: 1,
		},
	];
	await renderFn("with-note");
	expect(library?.resources.map(({ uid }) => uid)).toEqual([
		"art-line",
	]);
	await renderFn("unused");
	expect(library?.resources.map(({ uid }) => uid)).toEqual([
		"art-water",
	]);
	await renderFn("all");
	expect(library?.resources.map(({ uid }) => uid)).toEqual([
		"art-line",
		"art-spare",
		"art-water",
	]);

	// A new project may reuse resource UIDs and revision numbers, but not the previous index or Notes.
	state.project = {
		...project,
		projectId: "second",
		resources: [
			resourceFn("art-line", "Glacial cavern"),
		],
	};
	state.notes = [];
	await renderFn("with-note");
	expect(library?.resources).toEqual([]);
	await renderFn("all", "Glacial cavern");
	expect(
		library?.resources.map(({ uid, title }) => ({
			uid,
			title,
		})),
	).toEqual([
		{
			uid: "art-line",
			title: "Glacial cavern",
		},
	]);
	expect(library?.projectId).toBe("second");
});

it("reuses the prepared search across settled queries and unrelated Notes refreshes", async () => {
	state.project = projectFn();
	const usage = vi.spyOn(usageModule, "readGameResourceUsagesFn");
	const search = vi.spyOn(searchModule, "createFuzzySearchFn");
	await renderFn("all");
	expect(library?.resources).toHaveLength(3);
	expect(usage).not.toHaveBeenCalled();
	expect(search).not.toHaveBeenCalled();
	for (const query of [
		"art-spare",
		"Obsidian obelisk",
		"art-line",
	]) {
		state.notes = [];
		await renderFn("all", query);
		expect(library?.resources[0]?.uid).toBe(query === "art-line" ? "art-line" : "art-spare");
	}
	expect(search).toHaveBeenCalledTimes(1);
	expect(usage).not.toHaveBeenCalled();

	await renderFn("unused");
	expect(library?.resources.map(({ uid }) => uid)).toEqual([
		"art-spare",
	]);
	usage.mockClear();
	search.mockClear();
	for (const query of [
		"art-spare",
		"Obsidian obelisk",
		"AVIF",
	]) {
		state.notes = [];
		await renderFn("unused", query);
		expect(library?.resources.map(({ uid }) => uid)).toEqual([
			"art-spare",
		]);
	}
	expect(search).not.toHaveBeenCalled();
	expect(usage).not.toHaveBeenCalled();

	// The Notes stream returns fresh empty arrays while loading; they are not new search data.
	state.loading = true;
	await renderFn("with-note");
	search.mockClear();
	for (const query of [
		"art-spare",
		"Obsidian",
	]) {
		state.notes = [];
		await renderFn("with-note", query);
		expect(library?.resources).toEqual([]);
		expect(library?.notesLoading).toBe(true);
	}
	expect(search).not.toHaveBeenCalled();
	expect(usage).not.toHaveBeenCalled();
});
