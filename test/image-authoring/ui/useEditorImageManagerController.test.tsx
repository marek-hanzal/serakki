// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectProvider } from "~/authoring-session/ui/EditorProjectProvider";
import * as fuzzySearch from "~/fuzzy-search/fn/createFuzzySearchFn";
import { useEditorImageManagerController } from "~/image-authoring/ui/useEditorImageManagerController";
import type { ImageCatalogFilterSchema } from "~/image-authoring/schema/ImageCatalogFilterSchema";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";
import {
	projectFn,
	resourceFn,
} from "~test/artwork-authoring/ui/useEditorArtworkLibrary.test/fixtures";

const state = vi.hoisted(() => {
	const notes: NoteSchema.Type[] = [];
	return {
		notes,
	};
});
// Ranking owns neither the picker lease nor the command; the visual import lifecycle suite does.
vi.mock("~/resource-authoring/ui/useEditorResourceImport", () => ({
	useEditorResourceImport: () => ({
		filesInputRef: {
			current: null,
		},
		importDisabled: false,
		importPending: false,
		isImportPendingFn: () => false,
		onFilesChangeFn: () => undefined,
		openFilesImportFn: () => undefined,
	}),
}));
vi.mock("~/project-note/ui/useProjectNotes", () => ({
	useProjectNotes: () => ({
		notes: state.notes,
		loading: false,
	}),
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

it("filters Image ranking by live Notes and usage without rebuilding or mixing the catalog", async () => {
	const project = {
		...projectFn(),
		resources: [
			resourceFn("hero", "Copper landscape", "image"),
			resourceFn("spare", "Copper portrait", "image"),
			resourceFn("art", "Copper tile"),
		],
	};
	const build = vi.spyOn(fuzzySearch, "createFuzzySearchFn");
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const Probe = ({
		filter,
		query,
	}: {
		readonly filter: ImageCatalogFilterSchema.Type;
		readonly query: string;
	}) => {
		const controller = useEditorImageManagerController({
			filter,
			query,
		});
		return <output>{controller.resources.map(({ uid }) => uid).join(",")}</output>;
	};
	const renderFn = async (filter: ImageCatalogFilterSchema.Type, query = "copper") =>
		act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<EditorProjectProvider loaded={project}>
						<Probe
							filter={filter}
							query={query}
						/>
					</EditorProjectProvider>
				</RegistryContext.Provider>,
			),
		);
	try {
		await renderFn("unused");
		expect(container.textContent).toBe("spare");
		expect(build).toHaveBeenCalledTimes(1);
		expect(build.mock.calls[0]?.[0].candidates).toHaveLength(2);
		state.notes = [
			{
				noteId: "note",
				projectId: project.projectId,
				content: "Idea",
				itemUids: [],
				resourceUids: [
					"hero",
				],
				createdAtMs: 1,
				updatedAtMs: 1,
			},
		];
		await renderFn("with-note");
		expect(container.textContent).toBe("hero");
		state.notes = [
			{
				...state.notes[0]!,
				resourceUids: [
					"spare",
				],
			},
		];
		await renderFn("with-note");
		expect(container.textContent).toBe("spare");
		await renderFn("with-note", "AVIF");
		expect(container.textContent).toBe("spare");
		await renderFn("all", "");
		expect(container.textContent).toBe("hero,spare");
		expect(build).toHaveBeenCalledTimes(1);
	} finally {
		await act(async () => root.unmount());
		registry.dispose();
		container.remove();
		state.notes = [];
	}
});
