import { readHostedResourceUrlFn } from "~/hosted-publication/fn/readHostedResourceUrlFn";
import { Effect } from "effect";

import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { createMemoryProjectRepositoryFx } from "~/project-authoring/memory/fx/createMemoryProjectRepositoryFx";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { readGamePackFx } from "~/game-pack/fx/readGamePackFx";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { websitePlayground } from "../../playground/config/websitePlayground";

/** One browser-only editable projection of the packed playground; no native authoring host is installed. */
export const createEditorDemoSeedFx = Effect.fn("createEditorDemoSeedFx")(function* () {
	const pack = yield* readGamePackFx({
		url: websitePlayground.packUrl,
		expectedHash: websitePlayground.packHash,
		expectedProjectId: websitePlayground.projectId,
	});
	const config = pack.config;
	const project = yield* Effect.try({
		try: () =>
			ProjectPayloadSchema.parse({
				projectId: config.meta.id,
				title: config.meta.title,
				version: parseVersionFn(pack.version),
				createdAtMs: 0,
				updatedAtMs: 0,
				revision: pack.projectRevision,
				config,
				resources: pack.resources,
			}),
		catch: (cause) =>
			new ProjectRepositoryError({
				operation: "create-project",
				message: "The packed Editor playground could not be admitted.",
				cause,
			}),
	});
	return {
		projects: [
			project,
		],
		resources: pack.resources.map((resource) => ({
			identity: {
				projectId: project.projectId,
				resourceUid: resource.uid,
				version: resource.version,
			},
			source: {
				url: readHostedResourceUrlFn(websitePlayground.packUrl, resource),
			},
		})),
	} satisfies createMemoryProjectRepositoryFx.Props;
});
