import { Effect } from "effect";
import { commitProjectConfigFx } from "~/authoring-mcp/fx/commitProjectConfigFx";
import type { ImportTranslationsInputSchema } from "~/authoring-mcp/schema/ImportTranslationsInputSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { importPackTranslationsFn } from "~/pack-translation/fn/importPackTranslationsFn";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";

/** Source admission precedes one revision-guarded replacement or explicit partial merge. */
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
		mode === "patch" ? "Patched translations." : "Imported translations.",
		`Project ID: ${project.projectId}`,
		`Revision: ${commit.revision}`,
		`Language: ${input.document.language}`,
		...(mode === "patch"
			? [
					`Patched: ${input.document.entries.length}`,
				]
			: []),
		`Translations: ${imported.translations[input.document.language]?.length ?? 0}`,
		mode === "patch"
			? "Only supplied slots were replaced. Omitted translations and other languages were preserved."
			: "The imported language was replaced. Other languages were preserved.",
	].join("\n");
});
