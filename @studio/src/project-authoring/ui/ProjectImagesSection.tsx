import { Markdown } from "~/primitive/ui/Markdown";
import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { StudioFormSection } from "~studio/studio-control/ui/StudioFormSection";
import { useProjectFormSession } from "~studio/project-authoring/ui/useProjectFormSession";

export const ProjectImagesSection = () => {
	const { form } = useProjectFormSession();
	return (
		<StudioFormSection
			title="Hero image"
			variant="secondary"
			description={
				<Markdown>
					{
						"The Image shown by the launcher and game shell. Choose one from this project.\n"
					}
				</Markdown>
			}
		>
			<StudioFormCard>
				<form.AppField name="hero">
					{(field) => (
						<field.ResourceField
							emptyLabel="No images match this search."
							label="Hero image"
							resourceType="image"
						/>
					)}
				</form.AppField>
			</StudioFormCard>
		</StudioFormSection>
	);
};
