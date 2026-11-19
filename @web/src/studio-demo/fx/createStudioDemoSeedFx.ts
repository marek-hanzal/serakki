import { readDemoResourceUrlFn } from "~web/demo-game/fn/readDemoResourceUrlFn";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";

import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { readGamePackFx } from "~web/game-pack/fx/readGamePackFx";
import type { VersionSchema } from "~/game-version/schema/VersionSchema";
import type { VersionPartsSchema } from "~studio/game-version/schema/VersionPartsSchema";
import { siteContent } from "~web/site-home/constant/siteContent";

/** One browser-only editable projection of the packed playground; no native authoring host is installed. */
/** Materializes canonical project version parts from admitted external provenance. */
const parseVersionFn = (version: VersionSchema.Type): VersionPartsSchema.Type => {
	const separator = version.indexOf(".");
	const suffixSeparator = version.indexOf("-", separator + 1);
	return {
		major: Number(version.slice(0, separator)),
		minor: Number(
			version.slice(separator + 1, suffixSeparator < 0 ? undefined : suffixSeparator),
		),
		...(suffixSeparator < 0
			? {}
			: {
					suffix: version.slice(suffixSeparator + 1),
				}),
	};
};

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
