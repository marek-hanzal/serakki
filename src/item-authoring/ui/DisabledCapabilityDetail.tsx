import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { LucideIcon } from "lucide-react";
import type { OptionalCapability } from "~/item-authoring/type/OptionalCapability";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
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
