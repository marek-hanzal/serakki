import { createId } from "@paralleldrive/cuid2";
import { Effect } from "effect";

import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import type { ProjectDescriptor } from "~/project-authoring/schema/ProjectDescriptorSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const placeholderHeroBytes = Uint8Array.from(
	atob(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
	),
	(character) => character.charCodeAt(0),
);

/** Creates one schema-valid empty project through the canonical editor repository. */
export const createFreshProjectFx = Effect.fn("createFreshEditorProjectFx")(function* (
	projectIdCandidate: string,
) {
	const projectId = yield* Effect.try({
		try: () => IdSchema.parse(projectIdCandidate),
		catch: (cause) =>
			new Error("The new Editor project ID is invalid.", {
				cause,
			}),
	});
	const heroUid = createId();
	const config = GameConfigSchema.parse({
		meta: {
			id: projectId,
			title: "Untitled project",
			runtime: "mini",
			board: {
				width: 15,
				height: 9,
			},
		},
		resources: {
			hero: heroUid,
		},
		music: {
			playlist: [],
		},
		sfx: {
			events: {},
		},
		start: {
			currentSpace: 0,
			spaces: [],
		},
		items: {},
	});
	const repository = yield* ProjectRepository;
	const project = yield* repository.createProjectFx({
		version: {
			major: 1,
			minor: 0,
		},
		config,
		resources: [
			{
				uid: heroUid,
				type: "image",
				bytes: placeholderHeroBytes.slice(),
			},
		],
	});
	return project satisfies ProjectDescriptor;
});
