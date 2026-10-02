import { BookOpen } from "lucide-react";
import { EditorRootCard } from "~/authoring-shell/ui/EditorRootCard";
import type { Project } from "~/project-authoring/type/Project";
import { Markdown } from "~/ui/ui/Markdown";
import { Tx } from "~/translation/ui/Tx";
import { Status } from "~/ui/ui/Status";

export const ProjectIntroductionDetail = ({ project }: { readonly project: Project }) => (
	<EditorRootCard dataUi="ProjectIntroductionDetail">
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
	</EditorRootCard>
);
