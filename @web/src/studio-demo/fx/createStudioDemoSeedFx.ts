import { readDemoResourceUrlFn } from "~web/demo-game/fn/readDemoResourceUrlFn";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";

import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { readGamePackFx } from "~/game-pack/fx/readGamePackFx";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { siteContent } from "~web/site-home/constant/siteContent";

/** One browser-only editable projection of the packed playground; no native authoring host is installed. */
export const createStudioDemoSeedFx = Effect.fn("createStudioDemoSeedFx")(function* () {
	const pack = yield* readGamePackFx({
		url: siteContent.packUrl,
		expectedHash: siteContent.packHash,
		expectedProjectId: siteContent.projectId,
	});
	const config = serializeGameConfigFn(prepareGameConfigFn(pack.config, "compiled"));
	// The compiled demo has one visual body; both temporary authoring roles use those exact bytes.
	const resources = pack.resources.map((resource) =>
		resource.type === "artwork" || resource.type === "image"
			? {
					...resource,
					pack: {
						size: resource.size,
						version: resource.version,
					},
				}
			: resource,
	);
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
				resources,
			}),
		catch: (cause) =>
			new ProjectRepositoryError({
				operation: "create-project",
				message: "The packed Studio playground could not be admitted.",
				cause,
			}),
	});
	return {
		projects: [
			project,
		],
		resources: resources.map((resource) => {
			const source = {
				url: readDemoResourceUrlFn(siteContent.packUrl, resource),
			};
			return {
				identity: {
					projectId: project.projectId,
					resourceUid: resource.uid,
					version: resource.version,
				},
				source,
				...(resource.pack === undefined
					? {}
					: {
							pack: source,
						}),
			};
		}),
	} satisfies createMemoryProjectRepositoryFx.Props;
});
