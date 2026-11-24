import type { LucideIcon } from "lucide-react";
import { Power } from "lucide-react";
import { useIsPresent } from "motion/react";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { Status } from "~/primitive/ui/Status";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";

interface DisabledCapabilityStatusProps {
	readonly "data-action": string;
	readonly actionLabel: string;
	readonly icon: LucideIcon;
	readonly onEnableFn: () => void;
	readonly size?: "normal" | "large";
	readonly summary?: string;
	readonly title: string;
}

/** Explains one disabled optional capability in an Edit form and enables it in place, also on E. */
export const DisabledCapabilityStatus = ({
	"data-action": action,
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
					data-action={action}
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
