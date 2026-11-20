import type { LucideIcon } from "lucide-react";
import { Power } from "lucide-react";
import { useIsPresent } from "motion/react";

import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { Status } from "~/primitive/ui/Status";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";

interface StudioCapabilityStatusProps {
	readonly actionLabel: string;
	readonly dataUi?: string;
	readonly icon: LucideIcon;
	readonly onEnableFn: () => void;
	readonly size?: "normal" | "large";
	readonly summary?: string;
	readonly title: string;
}

/** Explains one disabled Studio capability before atomically creating its form subtree. */
export const StudioCapabilityStatus = ({
	actionLabel,
	dataUi,
	icon,
	onEnableFn,
	size = "normal",
	summary,
	title,
}: StudioCapabilityStatusProps) => {
	const present = useIsPresent();
	useSectionShortcuts({
		enabled: present,
		options: [
			{
				shortcut: "e",
			},
		],
		onSelectFn: () => {
			if (document.querySelector('[data-ui="Overlay"], [data-ui$="Dialog"]') !== null) return;
			onEnableFn();
		},
	});
	return (
		<Status
			action={
				<PrimaryButton
					data-action={actionLabel.toLowerCase()}
					className="gap-1.5"
					onClick={onEnableFn}
				>
					<Power className="size-4" />
					{actionLabel}
				</PrimaryButton>
			}
			dataUi={dataUi}
			icon={icon}
			size={size}
			description={summary}
			title={title}
			variant="flat"
		/>
	);
};
