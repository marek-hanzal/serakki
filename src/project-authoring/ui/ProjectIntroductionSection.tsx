import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioTextarea } from "~/studio-control/ui/StudioTextarea";
import { useProjectFormSession } from "~/project-authoring/ui/useProjectFormSession";
import { useTranslator } from "~/translation/ui/useTranslator";

export const ProjectIntroductionSection = () => {
	const { form, isSaving } = useProjectFormSession();
	const translator = useTranslator();
	return (
		<StudioFormCard>
			<form.Field name="introduction">
				{(field) => (
					<label
						className="grid gap-2"
						data-ui="ProjectIntroductionSection"
					>
						<span className="font-semibold">{translator.textFn("Introduction")}</span>
						<StudioTextarea
							minRows={20}
							maxRows={null}
							disabled={isSaving}
							name={field.name}
							value={field.state.value}
							onBlur={field.handleBlur}
							onChange={(event) => field.handleChange(event.currentTarget.value)}
							placeholder={translator.textFn("Write a welcome in Markdown…")}
						/>
					</label>
				)}
			</form.Field>
		</StudioFormCard>
	);
};
