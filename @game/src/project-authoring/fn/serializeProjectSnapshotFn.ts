import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";

/** Portable authored data only; native paths, resource leases and prepared indexes stay runtime-owned. */
export const serializeProjectSnapshotFn = (
	project: ProjectPayloadSchema.Type,
	notes: readonly NoteSchema.Type[],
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
		notes: Object.fromEntries(
			notes.map(({ noteId, projectId: _projectId, ...note }) => [
				noteId,
				structuredClone(note),
			]),
		),
	};
};
