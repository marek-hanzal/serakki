import { Download, Languages, Upload } from "lucide-react";
import { useRef } from "react";
import { useProjectTranslationsController } from "~studio/project-authoring/ui/useProjectTranslationsController";
import { StudioSelect } from "~studio/studio-control/ui/StudioSelect";
import { Button } from "~studio/ui/ui/Button";
import { Status } from "~studio/ui/ui/Status";

interface ProjectTranslationsProps extends useProjectTranslationsController.Props {}

export const ProjectTranslations = ({ project }: ProjectTranslationsProps) => {
	const controller = useProjectTranslationsController({
		project,
	});
	const fileRef = useRef<HTMLInputElement>(null);
	return (
		<Status
			dataUi="ProjectTranslations"
			size="large"
			variant="flat"
			icon={Languages}
			title="Translations"
			description="Export your game's English text, add translations in the file, then import it. Import replaces the translations for that file's language and keeps the other languages."
			action={
				<div className="grid gap-4">
					<StudioSelect
						label="Translation language"
						size="control"
						disabled={controller.pending}
						value={controller.language}
						onChangeFn={controller.setLanguageFn}
						options={[
							{
								value: "cs",
								label: "Čeština",
							},
							{
								value: "zh-Hans",
								label: "简体中文",
							},
						]}
					/>
					<div className="flex items-center justify-center gap-3">
						<Button
							data-action="export translations"
							className="gap-2"
							disabled={controller.pending}
							onClick={controller.exportFn}
						>
							<Download className="size-4" />
							Export JSON
						</Button>
						<Button
							data-action="import translations"
							className="gap-2"
							disabled={controller.pending}
							onClick={() => fileRef.current?.click()}
						>
							<Upload className="size-4" />
							Import JSON
						</Button>
						<input
							ref={fileRef}
							className="hidden"
							type="file"
							accept="application/json,.json"
							disabled={controller.pending}
							onChange={(event) => {
								const file = event.currentTarget.files?.[0];
								event.currentTarget.value = "";
								if (file !== undefined) controller.importFn(file);
							}}
						/>
					</div>
					{controller.pending ? (
						<p className="text-sm text-muted">Processing translations…</p>
					) : null}
					{controller.message === undefined ? null : (
						<p className="text-sm text-muted">{controller.message}</p>
					)}
					{controller.error === undefined ? null : (
						<p className="whitespace-pre-wrap text-sm text-danger">
							{controller.error instanceof Error
								? controller.error.message
								: String(controller.error)}
						</p>
					)}
				</div>
			}
		/>
	);
};
