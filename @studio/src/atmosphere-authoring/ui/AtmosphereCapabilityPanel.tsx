import { type LucideIcon, PowerOff } from "lucide-react";
import type { ReactNode } from "react";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { DisabledCapabilityStatus } from "~studio/studio-control/ui/DisabledCapabilityStatus";
import { StudioCapabilityTransition } from "~studio/studio-control/ui/StudioCapabilityTransition";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";

/** One optional phase capability in its own detail pane: Disable in its heading, or the disabled status that enables it, also on E. */
export const AtmosphereCapabilityPanel = <Value,>({
	title,
	icon,
	summary,
	value,
	onEnableFn,
	onDisableFn,
	children,
}: {
	readonly title: string;
	readonly icon: LucideIcon;
	readonly summary: string;
	/** The enabled capability; omission shows the disabled status. */
	readonly value: Value | undefined;
	readonly onEnableFn: () => void;
	readonly onDisableFn: () => void;
	readonly children: (value: Value) => ReactNode;
}) => {
	const name = title.toLowerCase();
	const enabled = value !== undefined;
	return (
		<StudioFormDetailPanel
			title={title}
			icon={icon}
			selectionKey={name}
			action={
				enabled ? (
					<LinkButton
						data-action={`disable atmosphere ${name}`}
						className="inline-flex items-center gap-1.5"
						onClick={onDisableFn}
					>
						<PowerOff className="size-4" />
						Disable
					</LinkButton>
				) : undefined
			}
			triggerFn={(openFn) => (
				<StudioPanelOpenButton
					data-action={`open atmosphere ${name}`}
					label={title}
					summary={summary}
					icon={icon}
					onOpenFn={openFn}
				/>
			)}
		>
			{() => (
				<StudioCapabilityTransition enabled={enabled}>
					{value === undefined ? (
						<DisabledCapabilityStatus
							data-action={`enable atmosphere ${name}`}
							icon={icon}
							size="large"
							title={`${title} disabled`}
							actionLabel="Enable"
							onEnableFn={onEnableFn}
						/>
					) : (
						children(value)
					)}
				</StudioCapabilityTransition>
			)}
		</StudioFormDetailPanel>
	);
};
