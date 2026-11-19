import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { StudioTextarea } from "~studio/studio-control/ui/StudioTextarea";
import { useProjectFormSession } from "~studio/project-authoring/ui/useProjectFormSession";

export const ProjectIntroductionSection = () => {
	const { form, isSaving } = useProjectFormSession();
	return (
		<StudioFormCard>
			<form.Field name="introduction">
				{(field) => (
					<div data-ui="ProjectIntroductionSection">
						<StudioTextarea
							minRows={20}
							maxRows={null}
							disabled={isSaving}
							name={field.name}
							value={field.state.value}
							onBlur={field.handleBlur}
							onChange={(event) => field.handleChange(event.currentTarget.value)}
							placeholder="Write a welcome in Markdown…"
						/>
					</div>
				)}
			</form.Field>
		</StudioFormCard>
	);
};
