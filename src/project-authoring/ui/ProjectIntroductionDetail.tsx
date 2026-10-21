import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { BookOpen } from "lucide-react";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";

import { Markdown } from "~/ui/ui/Markdown";
import { Tx } from "~/translation/ui/Tx";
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
				title={<Tx label="No introduction yet" />}
				description={<Tx label="New games start immediately." />}
			/>
		)}
	</StudioRootCard>
);
