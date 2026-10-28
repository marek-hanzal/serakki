import { Markdown } from "~/ui/ui/Markdown";
import { Unlink } from "lucide-react";
import { useMemo } from "react";

import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { StudioResourceUsageRow } from "~/resource-authoring/ui/StudioResourceUsageRow";
import { Status } from "~/ui/ui/Status";

/** UID matching keeps even wrongly typed references visible in either visual library. */
export const StudioVisualUsage = ({
	resourceUid,
	type,
}: {
	readonly resourceUid: string;
	readonly type: "artwork" | "image";
}) => {
	const project = useStudioProject();
	const artwork = type === "artwork";
	const usages = useMemo(
		() =>
			readGameResourceUsagesFn(project.config).filter(
				(usage) => usage.resourceUid === resourceUid,
			),
		[
			project.config,
			resourceUid,
		],
	);
	if (usages.length === 0)
		return (
			<Status
				dataUi={artwork ? "StudioArtworkUnused" : "StudioImageUnused"}
				description={
					<Markdown>
						{artwork
							? "No saved Item, Project role or Game Markdown references this Artwork."
							: "No saved Project role or Game Markdown references this Image."}
					</Markdown>
				}
				icon={Unlink}
				size="large"
				title={artwork ? "This artwork is not used" : "This image is not used"}
				variant="flat"
			/>
		);
	return (
		<section
			className="ak-list grid gap-2"
			data-ui={artwork ? "StudioArtworkUsage" : "StudioImageUsage"}
		>
			{usages.map((usage) => (
				<StudioResourceUsageRow
					dataUi={artwork ? "StudioResourceUsageRow" : "StudioImageUsageRow"}
					key={`${usage.owner}:${usage.path.join(".")}`}
					project={project}
					trailing={
						<span className="text-xs uppercase tracking-wide text-subtle">
							{usage.owner}
						</span>
					}
					usage={usage}
				/>
			))}
		</section>
	);
};
