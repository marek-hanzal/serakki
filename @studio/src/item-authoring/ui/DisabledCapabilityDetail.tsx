import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { LucideIcon } from "lucide-react";
import type { OptionalCapability } from "~studio/item-authoring/type/OptionalCapability";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { Status } from "~/primitive/ui/Status";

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
	readonly itemUid: number;
	readonly size?: "normal" | "large";
	readonly summary?: string;
	readonly title: string;
}) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	return (
		<Status
			action={
				<PrimaryButtonLink
					data-action={`enable ${capability}`}
					from={studioEntry}
					to="./items/$itemUid/form/$sectionId"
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
