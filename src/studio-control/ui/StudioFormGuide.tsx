import type { LucideIcon } from "lucide-react";
import type { PropsWithChildren } from "react";
import { Status } from "~/ui/ui/Status";

/** Quiet right-pane context while the form's existing heading stays with its fields. */
export const StudioFormGuide = ({
	children,
	icon,
	title,
}: PropsWithChildren<{
	readonly icon: LucideIcon;
	readonly title: string;
}>) => (
	<div
		className="grid min-h-full place-items-center"
		data-ui="StudioFormGuide"
	>
		<Status
			description={
				<span className="text-[color-mix(in_srgb,var(--ak-foreground)_85%,var(--ak-accent))]">
					{children}
				</span>
			}
			icon={icon}
			iconTone="primary"
			size="large"
			title={
				<span className="text-[color-mix(in_srgb,var(--ak-foreground)_75%,var(--ak-accent))]">
					{title}
				</span>
			}
			variant="flat"
		/>
	</div>
);
