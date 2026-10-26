import { Effect } from "effect";
import { commitProjectConfigFx } from "~/authoring-mcp/fx/commitProjectConfigFx";
import type { ImportTranslationsInputSchema } from "~/authoring-mcp/schema/ImportTranslationsInputSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { importPackTranslationsFn } from "~/pack-translation/fn/importPackTranslationsFn";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";

/** The shared importer validates source identity before one revision-guarded language replacement. */
export const importTranslationsFx = Effect.fn("importTranslationsFx")(function* ({
	input,
	project,
	repository,
	notifyProjectChangedFn,
}: {
	readonly input: ImportTranslationsInputSchema.Type;
	readonly project: ProjectPayloadSchema.Type;
	readonly repository: ProjectRepository.Service;
	readonly notifyProjectChangedFn: (projectId: string) => void;
}) {
	const imported = importPackTranslationsFn(project.config, input.document);
	if (!imported.success)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-config",
				message: imported.issues.join("\n"),
			}),
		);
	const commit = yield* commitProjectConfigFx({
		config: {
			...serializeGameConfigFn(project.config),
			translations: imported.translations,
		},
		notifyProjectChangedFn,
		project,
		repository,
		revision: input.revision,
	});
	return [
		"Imported translations.",
		`Project ID: ${project.projectId}`,
		`Revision: ${commit.revision}`,
		`Language: ${input.document.language}`,
		`Translations: ${imported.translations[input.document.language]?.length ?? 0}`,
		"The imported language was replaced. Other languages were preserved.",
	].join("\n");
});
