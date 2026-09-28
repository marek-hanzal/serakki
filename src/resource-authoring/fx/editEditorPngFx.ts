import { Effect } from "effect";

import { publishEditorProjectFx } from "~/authoring-session/fx/publishEditorProjectFx";
import { validateEditorArtworkFileFx } from "~/artwork-authoring/fx/validateEditorArtworkFileFx";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { validateEditorImageFileFx } from "~/image-authoring/fx/validateEditorImageFileFx";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";

/** Saves PNG metadata and optional bytes as one canonical Artwork or Image revision. */
export const editEditorPngFx = Effect.fn("editEditorPngFx")(function* ({
	file,
	projectId,
	resourceUid,
	title: candidateTitle,
	type,
}: {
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
								path: window.serakki.file.readPathFn(file),
								title,
							};
				const saved = yield* repository.replaceResourceFx({
					resourceUid,
					expectedRevision: project.revision,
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
