import type { LucideIcon } from "lucide-react";
import { Power } from "lucide-react";
import { useIsPresent } from "motion/react";

import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { Status } from "~/primitive/ui/Status";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";

interface DisabledCapabilityStatusProps {
	readonly actionLabel: string;
	readonly icon: LucideIcon;
	readonly onEnableFn: () => void;
	readonly size?: "normal" | "large";
	readonly summary?: string;
	readonly title: string;
}

/** The form counterpart of DisabledCapabilityDetail: explains one disabled capability and enables it in place, also on E. */
export const DisabledCapabilityStatus = ({
	actionLabel,
	icon,
	onEnableFn,
	size = "normal",
	summary,
	title,
}: DisabledCapabilityStatusProps) => {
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
			icon={icon}
			size={size}
			description={summary}
			title={title}
			variant="flat"
		/>
	);
};
