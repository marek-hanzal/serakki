import { RegistryContext, useAtom } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { use, useLayoutEffect, useMemo, useState } from "react";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { exportPackTranslationsFn } from "~studio/pack-translation/fn/exportPackTranslationsFn";
import type { PackTranslationLanguageSchema } from "~/pack-translation/schema/PackTranslationLanguageSchema";
import { importProjectTranslationsFx } from "~studio/project-authoring/fx/importProjectTranslationsFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";

type TranslationCommand =
	| {
			readonly type: "export";
			readonly language: PackTranslationLanguageSchema.Type;
			readonly project: ProjectPayloadSchema.Type;
			readonly canContinueFn: () => boolean;
	  }
	| {
			readonly type: "import";
			readonly file: File;
			readonly project: ProjectPayloadSchema.Type;
			readonly canContinueFn: () => boolean;
	  };

export namespace useProjectTranslationsController {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
	}
	export interface Output {
		readonly language: PackTranslationLanguageSchema.Type;
		readonly setLanguageFn: (language: PackTranslationLanguageSchema.Type) => void;
		readonly pending: boolean;
		readonly message: string | undefined;
		readonly error: unknown;
		readonly exportFn: () => void;
		readonly importFn: (file: File) => void;
	}
}

/** File I/O borrows this mounted source; admitted imports settle through the repository owner. */
export const useProjectTranslationsController = ({
	project,
}: useProjectTranslationsController.Props): useProjectTranslationsController.Output => {
	const registry = use(RegistryContext);
	const { canActFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: "translations",
	});
	const [language, setLanguageFn] = useState<PackTranslationLanguageSchema.Type>("cs");
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			project.projectId,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const commandAtom = useMemo(
		() =>
			RendererCommandRuntime.fn((command: TranslationCommand) =>
				Effect.gen(function* () {
					const isCurrentFn = () =>
						owner.active &&
						command.canContinueFn() &&
						registry.get(StudioProjectAtom(command.project.projectId)) ===
							command.project;
					if (!isCurrentFn()) return;
					if (command.type === "import") {
						const text = yield* Effect.tryPromise(() => command.file.text());
						if (!isCurrentFn()) return;
						const input: unknown = yield* Effect.try({
							try: () => JSON.parse(text),
							catch: () => new Error("Choose a valid translation JSON file."),
						});
						const result = yield* importProjectTranslationsFx({
							projectId: command.project.projectId,
							expectedRevision: command.project.revision,
							input,
						});
						return `Imported ${result.count} ${result.language} translations. This language was replaced; other languages were preserved.`;
					}
					const document = exportPackTranslationsFn(
						command.project.config,
						command.language,
					);
					yield* Effect.acquireUseRelease(
						Effect.sync(() =>
							URL.createObjectURL(
								new Blob(
									[
										`${JSON.stringify(document, undefined, "\t")}\n`,
									],
									{
										type: "application/json",
									},
								),
							),
						),
						(url) =>
							Effect.sync(() => {
								if (!isCurrentFn()) return;
								const anchor = window.document.createElement("a");
								anchor.href = url;
								anchor.download = `${encodeURIComponent(document.projectId)}.translations.${document.language}.json`;
								anchor.click();
							}).pipe(Effect.andThen(Effect.sleep(1)), Effect.uninterruptible),
						(url) => Effect.sync(() => URL.revokeObjectURL(url)),
					);
					return `Exported ${document.entries.length} English source fields for ${document.language}.`;
				}),
			).pipe(Atom.setIdleTTL(0)),
		[
			owner,
			registry,
		],
	);
	const [result, runCommandFn] = useAtom(commandAtom);
	const canStartFn = () =>
		owner.active &&
		canActFn() &&
		!registry.get(commandAtom).waiting &&
		registry.get(StudioProjectAtom(project.projectId)) === project;
	return {
		language,
		setLanguageFn: (value) => {
			if (canStartFn()) setLanguageFn(value);
		},
		pending: result.waiting,
		message: AsyncResult.isSuccess(result) && !result.waiting ? result.value : undefined,
		error: RendererRuntime.runSync(readSettledAsyncResultErrorFx(result)),
		exportFn: () => {
			if (canStartFn())
				runCommandFn({
					type: "export",
					project,
					language,
					canContinueFn: canActFn,
				});
		},
		importFn: (file) => {
			if (canStartFn())
				runCommandFn({
					type: "import",
					project,
					file,
					canContinueFn: canActFn,
				});
		},
	};
};
