// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { EditorVisualUsage } from "~/resource-authoring/ui/EditorVisualUsage";
import {
	editorTestPayload,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const state = vi.hoisted(() => {
	let project: ProjectPayloadSchema.Type | undefined;
	return {
		project,
	};
});

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => {
		if (state.project === undefined) throw new Error("Missing project fixture.");
		return state.project;
	},
}));

vi.mock("~/resource-authoring/ui/EditorResourceUsageRow", () => ({
	EditorResourceUsageRow: ({
		project,
		usage,
	}: {
		readonly project: ProjectPayloadSchema.Type;
		readonly usage: readGameResourceUsagesFn.Usage;
	}) => (
		<output
			data-project={project.projectId}
			data-uid={usage.resourceUid}
			data-type={usage.resourceType}
		/>
	),
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	"artwork",
	"image",
] as const)(
	"keeps wrong-type references visible by exact UID in %s and follows current UID and config",
	async (type) => {
		const project: ProjectPayloadSchema.Type = {
			projectId: editorTestPayload.config.meta.id,
			title: editorTestPayload.config.meta.title,
			version: {
				major: 1,
				minor: 0,
			},
			createdAtMs: 1,
			updatedAtMs: 1,
			revision: 0,
			config: prepareGameConfigFn({
				...editorTestPayload.config,
				resources: {
					hero: "hero",
					icon: "hero",
				},
				music: {
					playlist: [
						"hero",
						"hero-extra",
					],
				},
			}),
			resources: editorTestResources.map((resource) =>
				resource.uid === "hero"
					? {
							...resource,
							type,
						}
					: resource,
			),
		};
		state.project = project;
		const host = document.createElement("div");
		const root = createRoot(host);
		const renderFn = (resourceUid: string) =>
			act(async () =>
				root.render(
					<TranslationTestProvider>
						<EditorVisualUsage
							resourceUid={resourceUid}
							type={type}
						/>
					</TranslationTestProvider>,
				),
			);
		const readRowsFn = () =>
			Array.from(host.querySelectorAll("output"), (row) => ({
				uid: row.dataset.uid,
				type: row.dataset.type,
				projectId: row.dataset.project,
			}));
		try {
			await renderFn("hero");
			expect(readRowsFn()).toEqual([
				{
					uid: "hero",
					type: "artwork",
					projectId: project.projectId,
				},
				{
					uid: "hero",
					type: "image",
					projectId: project.projectId,
				},
				{
					uid: "hero",
					type: "music",
					projectId: project.projectId,
				},
			]);
			await renderFn("item-water");
			expect(readRowsFn()).toEqual([
				{
					uid: "item-water",
					type: "artwork",
					projectId: project.projectId,
				},
			]);
			await renderFn("hero");
			state.project = {
				...project,
				config: prepareGameConfigFn(editorTestPayload.config),
			};
			await renderFn("hero");
			expect(readRowsFn()).toEqual([
				{
					uid: "hero",
					type: "image",
					projectId: project.projectId,
				},
			]);
		} finally {
			await act(async () => root.unmount());
			state.project = undefined;
		}
	},
);
