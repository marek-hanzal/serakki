import { ArrowUpRight } from "lucide-react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";

/** Opens the selected definition using its stable identity. */
export const AtmosphereDetailReference = ({
	atmosphereUid,
}: {
	readonly atmosphereUid: number;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const atmosphere = project.config.atmospheres.find(({ uid }) => uid === atmosphereUid);
	if (atmosphere === undefined) return null;
	return (
		<LinkButtonLink
			data-action={`open atmosphere ${atmosphere.uid}`}
			data-ui="AtmosphereDetailReference"
			from={studioEntry}
			to="./atmospheres/$atmosphereUid/detail"
			params={{
				projectId: project.projectId,
				atmosphereUid: atmosphere.uid,
			}}
			className="inline-flex items-center gap-1"
		>
			{atmosphere.title}
			<ArrowUpRight className="size-3.5 text-muted" />
		</LinkButtonLink>
	);
};
