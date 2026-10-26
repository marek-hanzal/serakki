import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioTextarea } from "~/studio-control/ui/StudioTextarea";
import { useProjectFormSession } from "~/project-authoring/ui/useProjectFormSession";

export const ProjectIntroductionSection = () => {
	const { form, isSaving } = useProjectFormSession();
	return (
		<StudioFormCard>
			<form.Field name="introduction">
				{(field) => (
					<label
						className="grid gap-2"
						data-ui="ProjectIntroductionSection"
					>
						<span className="font-semibold">Introduction</span>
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
					</label>
				)}
			</form.Field>
		</StudioFormCard>
	);
};
