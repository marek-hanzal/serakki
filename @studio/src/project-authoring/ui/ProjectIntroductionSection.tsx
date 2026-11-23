import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { StudioTextarea } from "~studio/studio-control/ui/StudioTextarea";
import { useProjectFormSession } from "~studio/project-authoring/ui/useProjectFormSession";

export const ProjectIntroductionSection = () => {
	const { value, editFn, pending } = useProjectFormSession();
	return (
		<StudioFormCard>
			<div data-ui="ProjectIntroductionSection">
				<StudioTextarea
					minRows={20}
					maxRows={null}
					disabled={pending}
					name="introduction"
					value={value.introduction}
					onChange={(event) =>
						editFn({
							introduction: event.currentTarget.value,
						})
					}
					placeholder="Write a welcome in Markdown…"
				/>
			</div>
		</StudioFormCard>
	);
};
