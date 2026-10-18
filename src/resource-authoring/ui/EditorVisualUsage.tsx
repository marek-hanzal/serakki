import { Unlink } from "lucide-react";
import { useMemo } from "react";

import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { EditorResourceUsageRow } from "~/resource-authoring/ui/EditorResourceUsageRow";
import { Mx } from "~/translation/ui/Mx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { Status } from "~/ui/ui/Status";

/** UID matching keeps even wrongly typed references visible in either visual library. */
export const EditorVisualUsage = ({
	resourceUid,
	type,
}: {
	readonly resourceUid: string;
	readonly type: "artwork" | "image";
}) => {
	const project = useEditorProject();
	const translator = useTranslator();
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
				dataUi={artwork ? "EditorArtworkUnused" : "EditorImageUnused"}
				description={
					<Mx
						label={
							artwork
								? "Artwork usage empty description"
								: "Image usage empty description"
						}
					/>
				}
				icon={Unlink}
				size="large"
				title={translator.textFn(
					artwork ? "This artwork is not used" : "This image is not used",
				)}
				variant="flat"
			/>
		);
	return (
		<section
			className="ak-list grid gap-2"
			data-ui={artwork ? "EditorArtworkUsage" : "EditorImageUsage"}
		>
			{usages.map((usage) => (
				<EditorResourceUsageRow
					dataUi={artwork ? "EditorResourceUsageRow" : "EditorImageUsageRow"}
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
