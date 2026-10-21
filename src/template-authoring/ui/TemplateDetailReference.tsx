import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";

import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";

/** Links an authored board-template reference when its target still exists. */
export const TemplateDetailReference = ({
	children,
	templateUid,
}: {
	readonly children: ReactNode;
	readonly templateUid: string;
}) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const template = project.config.templates?.find((entry) => entry.uid === templateUid);
	if (template === undefined) return <span>{children}</span>;

	return (
		<LinkButtonLink
			data-action={`open template ${templateUid}`}
			from={studioEntry}
			to="./templates/$templateUid/detail/$sectionId"
			params={{
				projectId: project.projectId,
				templateUid,
				sectionId: "general",
			}}
			className="group inline-flex min-w-0 items-center gap-1 font-[inherit]"
			data-ui="TemplateDetailReference"
		>
			{children}
			<ArrowUpRight className="size-3.5 shrink-0 text-muted transition-colors group-hover:text-accent" />
		</LinkButtonLink>
	);
};
