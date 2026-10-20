import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import type { LucideIcon } from "lucide-react";
import type { OptionalCapability } from "~/item-authoring/type/OptionalCapability";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { Status } from "~/ui/ui/Status";

/** Opens the capability form with explicit enable intent, leaving persistence to Save. */
export const DisabledCapabilityDetail = ({
	actionLabel,
	capability,
	icon,
	itemUid,
	size = "normal",
	summary,
	title,
}: {
	readonly actionLabel: string;
	readonly capability: OptionalCapability;
	readonly icon: LucideIcon;
	readonly itemUid: string;
	readonly size?: "normal" | "large";
	readonly summary?: string;
	readonly title: string;
}) => {
	const studioEntry = useStudioEntry();

	const project = useEditorProject();
	return (
		<Status
			action={
				<PrimaryButtonLink
					data-action={`enable ${capability}`}
					from={studioEntry}
					to="./editor/items/$itemUid/form/$sectionId"
					params={{
						projectId: project.projectId,
						itemUid,
						sectionId: capability,
					}}
					search={{
						enable: capability,
					}}
				>
					{actionLabel}
				</PrimaryButtonLink>
			}
			icon={icon}
			size={size}
			description={summary}
			title={title}
			variant="flat"
		/>
	);
};
