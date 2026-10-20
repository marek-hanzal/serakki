import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorProjectProvider } from "~/authoring-session/ui/EditorProjectProvider";
import { useEditorProjectSearch } from "~/authoring-session/ui/useEditorProjectSearch";
import * as fuzzySearch from "~/fuzzy-search/fn/createFuzzySearchFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";

import type { EditorProjectSearch } from "~/project-search/type/EditorProjectSearch";
import { projectFn } from "~test/artwork-authoring/ui/useEditorArtworkLibrary.test/fixtures";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

it("shares one index across consumers and retires it on same-marker publication, Refresh replacement and project switch", async () => {
	const build = vi.spyOn(fuzzySearch, "createFuzzySearchFn");
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const seen = new Map<string, EditorProjectSearch>();
	const Probe = ({ name, query }: { readonly name: string; readonly query: string }) => {
		const search = useEditorProjectSearch();
		seen.set(name, search);
		return (
			<output>
				{search
					.searchItemsFn(query)
					.map(({ uid, title }) => `${uid}:${title}`)
					.join(",")}
			</output>
		);
	};
	const loaded = projectFn();
	const renderFn = async (query: string, project = loaded) =>
		act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<EditorProjectProvider loaded={project}>
						<Probe
							name="list"
							query={query}
						/>
						<Probe
							name="picker"
							query={query}
						/>
					</EditorProjectProvider>
				</RegistryContext.Provider>,
			),
		);
	const replaceItemFn = (
		project: ProjectPayloadSchema.Type,
		uid: string,
		title: string,
	): ProjectPayloadSchema.Type => {
		const config = serializeGameConfigFn(project.config);
		const water = config.items.water;
		if (water === undefined) throw new Error("Missing fixture Item.");
		return {
			...project,
			config: prepareGameConfigFn({
				...config,
				items: {
					[uid]: {
						...water,
						uid,
						title,
						description: undefined,
					},
				},
			}),
		};
	};
	try {
		await renderFn("");
		expect(seen.get("list")).toBe(seen.get("picker"));
		expect(build).not.toHaveBeenCalled();
		const initial = seen.get("list");
		await renderFn("Water");
		await renderFn("water");
		expect(build).toHaveBeenCalledTimes(1);
		expect(seen.get("list")).toBe(initial);

		const renamed = replaceItemFn(loaded, "water", "Volcanic caldera");
		// Ordinary same-marker publications must also replace the search owner.
		await act(async () =>
			registry.set(EditorProjectAtom(loaded.projectId), {
				project: renamed,
			}),
		);
		await renderFn("Volcanic caldera");
		expect(seen.get("list")).not.toBe(initial);
		expect(seen.get("list")).toBe(seen.get("picker"));
		expect(container.textContent).toBe("water:Volcanic calderawater:Volcanic caldera");
		expect(build).toHaveBeenCalledTimes(2);
		const published = seen.get("list");

		const refreshed = replaceItemFn(loaded, "glacier", "Glacial cavern");
		await act(async () =>
			registry.set(EditorProjectAtom(loaded.projectId), {
				replacement: refreshed,
			}),
		);
		await renderFn("Volcanic caldera");
		expect(container.textContent).toBe("");
		await renderFn("Glacial cavern");
		expect(container.textContent).toBe("glacier:Glacial cavernglacier:Glacial cavern");
		expect(seen.get("list")).not.toBe(published);
		expect(build).toHaveBeenCalledTimes(3);

		await renderFn("Water", {
			...loaded,
			projectId: "another-project",
		});
		expect(container.textContent).toBe("water:Waterwater:Water");
		expect(build).toHaveBeenCalledTimes(4);
	} finally {
		await act(async () => root.unmount());
		registry.dispose();
		container.remove();
	}
});
