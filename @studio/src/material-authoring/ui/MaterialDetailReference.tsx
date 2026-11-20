import type { ReactNode } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";

/** Links authored surface identity to its owning Material editor. */
export const MaterialDetailReference = ({
	materialUid,
	children,
	className,
}: {
	readonly materialUid: number;
	readonly children?: ReactNode;
	readonly className?: string;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const material = project.config.materials.find(({ uid }) => uid === materialUid);
	if (material === undefined)
		return <span className={className}>{materialUid} · Missing material</span>;
	return (
		<LinkButtonLink
			data-action={`open material ${materialUid}`}
			className={className}
			from={studioEntry}
			to="./materials/$materialUid/detail"
			params={{
				projectId: project.projectId,
				materialUid,
			}}
		>
			{children ?? material.title}
		</LinkButtonLink>
	);
};
