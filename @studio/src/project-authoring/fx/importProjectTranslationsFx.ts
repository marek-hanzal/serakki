import { Effect } from "effect";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { importPackTranslationsFn } from "~studio/pack-translation/fn/importPackTranslationsFn";
import { PackTranslationExchangeSchema } from "~studio/pack-translation/schema/PackTranslationExchangeSchema";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

export namespace importProjectTranslationsFx {
	export interface Props {
		readonly projectId: string;
		readonly expectedRevision: number;
		readonly input: unknown;
	}
}

/** Replaces one language against the exact accepted source and existing write admission. */
export const importProjectTranslationsFx = Effect.fn("importProjectTranslationsFx")(function* ({
	projectId,
	expectedRevision,
	input,
}: importProjectTranslationsFx.Props) {
	const project = yield* (yield* ProjectRepository).readProjectFx(projectId);
	if (project === null)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "project-not-found",
				message: `Project ${projectId} does not exist.`,
			}),
		);
	if (project.revision !== expectedRevision)
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "replace-config",
				reason: "revision-conflict",
				message:
					"The project changed while choosing the translation file. Choose it again against the current source.",
			}),
		);
	const imported = importPackTranslationsFn(project.config, input);
	if (!imported.success)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-config",
				message: imported.issues.join("\n"),
			}),
		);
	const exchange = yield* Effect.try({
		try: () => PackTranslationExchangeSchema.parse(input),
		catch: (cause) =>
			new ProjectOperationError({
				reason: "invalid-config",
				message: "The translation document is invalid.",
				cause,
			}),
	});
	yield* saveProjectConfigFx({
		projectId,
		expectedRevision,
		config: {
			...serializeGameConfigFn(project.config),
			translations: imported.translations,
		},
	});
	return {
		language: exchange.language,
		count: imported.translations[exchange.language]?.length ?? 0,
	};
});
