import { Effect, Option } from "effect";
import { StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";

import { publishStudioProjectFx } from "~studio/authoring-session/fx/publishStudioProjectFx";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";

export namespace editStudioVisualFx {
	export interface Props {
		readonly expectedRevision: number;
		readonly file?: File;
		readonly projectId: string;
		readonly resourceUid: number;
		readonly title: string;
		readonly type: "artwork" | "image";
	}
}

/** Saves visual metadata and optional bytes as one canonical Artwork or Image revision. */
export const editStudioVisualFx = Effect.fn("editStudioVisualFx")(function* ({
	expectedRevision,
	file,
	projectId,
	resourceUid,
	title: candidateTitle,
	type,
}: editStudioVisualFx.Props) {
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
							message: `Studio project ${projectId} changed from revision ${expectedRevision} to ${project.revision} before this write could commit.`,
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
				const saved =
					file === undefined
						? yield* repository.replaceResourceFx({
								resourceUid,
								expectedRevision,
								projectId,
								resource: {
									type,
									uid: resourceUid,
									title,
								},
							})
						: yield* Effect.flatMap(
								Effect.serviceOption(StudioResourceFiles),
								(files) =>
									Option.getOrUndefined(files)?.replaceResourceFx({
										projectId,
										resourceUid,
										expectedRevision,
										title,
										type,
										file,
									}) ??
									Effect.fail(
										new ProjectRepositoryError({
											operation: "replace-resource",
											message:
												"Replacing resource files is unavailable in this Studio.",
										}),
									),
							);

				yield* publishStudioProjectFx(projectId, {
					project: saved,
				});
				return saved;
			}),
		),
	);
});
