import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";

import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";

/** Links an authored space reference when its target still exists. */
export const SpaceDetailReference = ({
	children,
	spaceUid,
}: {
	readonly children: ReactNode;
	readonly spaceUid: number;
}) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const space = project.config.spaces?.find((entry) => entry.uid === spaceUid);
	if (space === undefined) return <span>{children}</span>;

	return (
		<LinkButtonLink
			data-action={`open space ${spaceUid}`}
			from={studioEntry}
			to="./spaces/$spaceUid/detail/$sectionId"
			params={{
				projectId: project.projectId,
				spaceUid,
				sectionId: "general",
			}}
			className="group inline-flex min-w-0 items-center gap-1 font-[inherit]"
			data-ui="SpaceDetailReference"
		>
			{children}
			<ArrowUpRight className="size-3.5 shrink-0 text-muted transition-colors group-hover:text-accent" />
		</LinkButtonLink>
	);
};
