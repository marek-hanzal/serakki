import { Effect } from "effect";
import { commitProjectConfigFx } from "~studio/authoring-mcp/fx/commitProjectConfigFx";
import type { ImportTranslationsInputSchema } from "~studio/authoring-mcp/schema/ImportTranslationsInputSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { importPackTranslationsFn } from "~studio/pack-translation/fn/importPackTranslationsFn";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

/** Source admission precedes one guarded replacement or explicit partial merge. */
export const importTranslationsFx = Effect.fn("importTranslationsFx")(function* ({
	input,
	project,
	repository,
	notifyProjectChangedFn,
	mode = "replace",
}: {
	readonly input: ImportTranslationsInputSchema.Type;
	readonly project: ProjectPayloadSchema.Type;
	readonly repository: ProjectRepository.Service;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly mode?: "replace" | "patch";
}) {
	const imported = importPackTranslationsFn(project.config, input.document, mode);
	if (!imported.success)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-config",
				message: imported.issues.join("\n"),
			}),
		);
	yield* commitProjectConfigFx({
		config: {
			...serializeGameConfigFn(project.config),
			translations: imported.translations,
		},
		notifyProjectChangedFn,
		project,
		repository,
	});
	return {
		language: input.document.language,
		...(mode === "patch"
			? {
					patched: input.document.entries.length,
				}
			: {}),
		translations: imported.translations[input.document.language]?.length ?? 0,
	};
});
