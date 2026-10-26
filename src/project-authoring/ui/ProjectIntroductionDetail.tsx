import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { BookOpen } from "lucide-react";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";

import { Markdown } from "~/ui/ui/Markdown";
import { Status } from "~/ui/ui/Status";

export const ProjectIntroductionDetail = ({
	project,
}: {
	readonly project: ProjectPayloadSchema.Type;
}) => (
	<StudioRootCard dataUi="ProjectIntroductionDetail">
		{project.config.meta.introduction?.trim() ? (
			<Markdown>{project.config.meta.introduction}</Markdown>
		) : (
			<Status
				dataUi="ProjectIntroductionEmpty"
				icon={BookOpen}
				size="large"
				variant="flat"
				title="No introduction yet"
				description="New games start immediately."
			/>
		)}
	</StudioRootCard>
);
