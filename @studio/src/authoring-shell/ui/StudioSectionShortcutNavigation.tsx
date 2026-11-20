import { ShortcutLabel } from "~studio/studio-control/ui/ShortcutLabel";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";
import { Tooltip } from "~/primitive/ui/Tooltip";
import type { LucideIcon } from "lucide-react";
import { sectionLinkClassName } from "~/primitive/constant/sectionLinkClassName";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { LinkButton } from "~/primitive/ui/LinkButton";

export namespace StudioSectionShortcutNavigation {
	export interface Option<Value extends string> {
		readonly icon?: LucideIcon;
		readonly label: string;
		readonly shortcut: string;
		readonly value: Value;
	}
}

interface StudioSectionShortcutNavigationProps<Value extends string> {
	readonly dataUi: string;
	readonly enabled?: boolean;
	readonly onChangeFn: (value: Value) => void;
	readonly options: ReadonlyArray<StudioSectionShortcutNavigation.Option<Value>>;
	readonly value: Value;
}

/** Renders compact link-like choices inside a section bar without presenting another tab row. */
export const StudioSectionShortcutNavigation = <Value extends string>({
	dataUi,
	enabled = true,
	onChangeFn,
	options,
	value,
}: StudioSectionShortcutNavigationProps<Value>) => {
	useSectionShortcuts({
		enabled,
		options,
		onSelectFn: (option) => onChangeFn(option.value),
	});
	return (
		<>
			{options.map((option) => {
				const Icon = option.icon;
				return (
					<Tooltip
						key={option.value}
						content={`${option.label} · ${formatForDisplay({
							key: option.shortcut,
						})}`}
						placement="bottom"
					>
						<LinkButton
							data-action={`open section ${option.value}`}
							disabled={!enabled}
							className={`${sectionLinkClassName} gap-1.5`}
							onClick={() => onChangeFn(option.value)}
							{...readDataUiFn({
								dataUi,
								state: {
									selected: value === option.value,
								},
							})}
						>
							{Icon === undefined ? null : <Icon className="size-4 shrink-0" />}
							<ShortcutLabel
								label={option.label}
								shortcut={option.shortcut}
							/>
						</LinkButton>
					</Tooltip>
				);
			})}
		</>
	);
};
