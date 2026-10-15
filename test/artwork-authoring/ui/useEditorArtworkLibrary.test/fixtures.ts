import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";

import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

export const resourceFn = (
	uid: string,
	title = uid,
	type: ProjectResourceSchema.Type["type"] = "artwork",
): ProjectResourceSchema.Type => ({
	uid,
	title,
	type,
	size: 1,
	version: "1",
});

export const projectFn = (): ProjectPayloadSchema.Type =>
	ProjectPayloadSchema.parse({
		projectId: editorTestConfig.meta.id,
		title: editorTestConfig.meta.title,
		revision: 1,
		createdAtMs: 1,
		updatedAtMs: 1,
		version: {
			major: 1,
			minor: 0,
		},
		config: {
			...editorTestConfig,
			items: {
				water: {
					...editorTestConfig.items.water,
					artwork: {
						default: [
							"art-water",
						],
						scale: 1,
					},
					lines: [
						{
							uid: "water-line",
							title: "Water line",
							artwork: "art-line",
							runtimeMs: 1000,
							input: [],
							rules: [],
						},
					],
				},
			},
		},
		resources: [
			resourceFn("art-water", "Azure waterfall"),
			resourceFn("art-line", "Wooden bucket"),
			resourceFn("art-spare", "Obsidian obelisk"),
			resourceFn("hero", "Hero portrait", "image"),
		],
	});
