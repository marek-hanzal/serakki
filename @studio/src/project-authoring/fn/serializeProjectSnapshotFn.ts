import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import type { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

/** Portable authored data only; native paths, resource leases and prepared indexes stay runtime-owned. */
export const serializeProjectSnapshotFn = (
	project: ProjectPayloadSchema.Type,
): ProjectSchema.Type => {
	const { $schema: _schema, ...config } = serializeGameConfigFn(project.config);
	return {
		serakki: SerakkiAppVersion,
		revision: project.revision,
		version: {
			...project.version,
		},
		config,
		resources: project.resources.map(({ uid, type, title }) => ({
			uid,
			type,
			title,
		})),
	};
};
