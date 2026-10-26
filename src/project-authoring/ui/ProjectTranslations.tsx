import { Download, Upload } from "lucide-react";
import { useRef } from "react";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { DetailSection } from "~/item-authoring/ui/DetailSection";
import { useProjectTranslationsController } from "~/project-authoring/ui/useProjectTranslationsController";
import { StudioSelect } from "~/studio-control/ui/StudioSelect";
import { Button } from "~/ui/ui/Button";

interface ProjectTranslationsProps extends useProjectTranslationsController.Props {}

export const ProjectTranslations = ({ project }: ProjectTranslationsProps) => {
	const controller = useProjectTranslationsController({
		project,
	});
	const fileRef = useRef<HTMLInputElement>(null);
	return (
		<StudioRootCard dataUi="ProjectTranslations">
			<DetailSection title="Translations">
				<div className="grid gap-4">
					<p className="text-sm leading-6 text-muted">
						Author in English. Export a JSON document, translate it externally, then
						import it to replace that language. Exporting and reimporting removes
						translations whose source no longer exists.
					</p>
					<div className="flex items-center gap-3">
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
			</DetailSection>
		</StudioRootCard>
	);
};
