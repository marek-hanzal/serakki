import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { useResourceUrl } from "~studio/authoring-session/ui/useResourceUrl";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";

export const ProjectImagesDetail = ({
	project,
}: {
	readonly project: ProjectPayloadSchema.Type;
}) => {
	const heroResourceUid = project.config.resources.hero;
	const heroUrl = useResourceUrl(heroResourceUid);
	return (
		<StudioRootCard
			className="justify-items-center"
			dataUi="StudioProjectImagesDetail"
		>
			{heroUrl === undefined ? (
				<span className="font-mono text-sm text-muted">{heroResourceUid}</span>
			) : (
				<MediaImage
					className="max-h-[45dvh] w-full max-w-3xl object-contain"
					src={heroUrl}
					alt=""
					draggable={false}
				/>
			)}
		</StudioRootCard>
	);
};
