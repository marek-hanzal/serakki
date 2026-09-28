import { Unlink } from "lucide-react";
import { useMemo } from "react";

import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { EditorResourceUsageRow } from "~/resource-authoring/ui/EditorResourceUsageRow";
import { Mx } from "~/translation/ui/Mx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { Status } from "~/ui/ui/Status";

/** Shows exact saved Project references to this Image. */
export const EditorImageUsage = ({ resourceUid }: { readonly resourceUid: string }) => {
	const project = useEditorProject();
	const translator = useTranslator();
	const usages = useMemo(
		() =>
			readGameResourceUsagesFn(project.config).filter(
				(usage) => usage.resourceUid === resourceUid && usage.resourceType === "image",
			),
		[
			project.config,
			resourceUid,
		],
	);
	if (usages.length === 0)
		return (
			<Status
				dataUi="EditorImageUnused"
				description={<Mx label="Image usage empty description" />}
				icon={Unlink}
				size="large"
				title={translator.textFn("This image is not used")}
				variant="flat"
			/>
		);
	return (
		<section
			className="ak-list grid gap-2"
			data-ui="EditorImageUsage"
		>
			{usages.map((usage) => (
				<EditorResourceUsageRow
					dataUi="EditorImageUsageRow"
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
