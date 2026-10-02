import { Effect, Option } from "effect";
import { EditorResourceSourcePath } from "~/resource-authoring/service/EditorResourceSourcePath";

import { publishEditorProjectFx } from "~/authoring-session/fx/publishEditorProjectFx";
import { validateEditorArtworkFileFx } from "~/artwork-authoring/fx/validateEditorArtworkFileFx";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { validateEditorImageFileFx } from "~/image-authoring/fx/validateEditorImageFileFx";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";

/** Saves visual metadata and optional bytes as one canonical Artwork or Image revision. */
export const editEditorVisualFx = Effect.fn("editEditorVisualFx")(function* ({
	expectedRevision,
	file,
	projectId,
	resourceUid,
	title: candidateTitle,
	type,
}: {
	readonly expectedRevision: number;
	readonly file?: File;
	readonly projectId: string;
	readonly resourceUid: string;
	readonly title: string;
	readonly type: "artwork" | "image";
}) {
	const { title } = yield* Effect.try({
		try: () =>
			ResourceMetadataSchema.parse({
				title: candidateTitle,
			}),
		catch: (cause) =>
			new ProjectOperationError({
				reason: "invalid-resource-title",
				message: `${type === "artwork" ? "Artwork" : "Image"} title must not be empty.`,
				cause,
			}),
	});
	const repository = yield* ProjectRepository;
	const admission = yield* ProjectWriteAdmission;
	yield* Effect.yieldNow;
	return yield* admission.admitWriteFx(
		"replace-resource",
		Effect.uninterruptible(
			Effect.gen(function* () {
				const project = yield* repository.readProjectFx(projectId);
				if (project !== null && project.revision !== expectedRevision)
					return yield* Effect.fail(
						new ProjectRepositoryError({
							operation: "replace-resource",
							reason: "revision-conflict",
							message: `Editor project ${projectId} changed from revision ${expectedRevision} to ${project.revision} before this write could commit.`,
						}),
					);
				const existing = project?.resources.find(({ uid }) => uid === resourceUid);
				if (project === null || existing?.type !== type)
					return yield* Effect.fail(
						new ProjectOperationError({
							reason: type === "artwork" ? "invalid-artwork" : "invalid-image",
							message: `${type === "artwork" ? "Artwork" : "Image"} ${resourceUid} no longer exists.`,
						}),
					);
				const resource =
					file === undefined
						? {
								type,
								uid: resourceUid,
								title,
							}
						: {
								...(type === "artwork"
									? yield* validateEditorArtworkFileFx(file, resourceUid)
									: yield* validateEditorImageFileFx(file, resourceUid)),
								path: yield* Effect.flatMap(
									Effect.serviceOption(EditorResourceSourcePath),
									(source) =>
										Option.getOrUndefined(source)?.readSourcePathFx(file) ??
										Effect.fail(
											new ProjectRepositoryError({
												operation: "replace-resource",
												message:
													"Replacing resource files is unavailable in this Editor.",
											}),
										),
								),
								title,
							};
				const saved = yield* repository.replaceResourceFx({
					resourceUid,
					expectedRevision,
					projectId,
					resource,
				});
				yield* publishEditorProjectFx(projectId, {
					project: saved,
				});
				return saved;
			}),
		),
	);
});
