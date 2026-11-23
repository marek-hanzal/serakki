import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { useProjectFormSession } from "~studio/project-authoring/ui/useProjectFormSession";

export const ProjectIntroductionSection = () => {
	const { value, editFn, pending } = useProjectFormSession();
	return (
		<StudioRootCard dataUi="StudioFormCard">
			<div data-ui="ProjectIntroductionSection">
				{/* Grows with its Markdown from a twenty-row floor; the page scrolls beyond that. */}
				<textarea
					className={`${StudioInputClassName} resize-none overflow-y-auto leading-6`}
					rows={20}
					style={{
						fieldSizing: "content",
						minHeight: "calc(20lh + 1rem + 2px)",
					}}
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
		</StudioRootCard>
	);
};
