import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";
import { formatForDisplay } from "@tanstack/react-hotkeys";

import { sectionLinkClassName } from "~/ui/constant/sectionLinkClassName";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import type { SectionDescriptor } from "~/item-authoring/type/SectionDescriptor";
import type { SectionId } from "~/item-authoring/type/SectionId";
import {
	Factory,
	ClipboardCheck,
	Gauge,
	GitBranch,
	Hourglass,
	Image,
	Lightbulb,
	Link2,
	ListChecks,
	Inbox,
	Network,
	Package,
	Radar,
	Repeat2,
	Route,
	Send,
	Sparkles,
	StickyNote,
	Tags,
	Trash2,
	Workflow,
	type LucideIcon,
} from "lucide-react";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

const SectionIcons = {
	identity: Package,
	groups: Tags,
	artwork: Image,
	lighting: Lightbulb,
	rulesets: ListChecks,
	conditions: GitBranch,
	influences: Sparkles,
	counters: Gauge,
	lines: Workflow,
	apply: Send,
	receive: Inbox,
	production: Factory,
	interval: Repeat2,
	lifetime: Hourglass,
	reactions: Radar,
	moves: Route,
	chain: Link2,
	paths: Route,
	connections: Network,
	diagnostics: ClipboardCheck,
	notes: StickyNote,
	delete: Trash2,
} as const satisfies Record<SectionId, LucideIcon>;

const activeProps = {
	"data-ui-selected": true,
} as const;
const inactiveProps = {
	"data-ui-selected": false,
} as const;

export namespace SectionLink {
	export interface Props {
		readonly defaultTitle?: string;
		readonly destination?: "detail" | "form";
		readonly create?: boolean;
		readonly itemUid: string;
		readonly projectId: string;
		readonly resourceUid?: string;
		readonly section: SectionDescriptor;
		readonly enabled: boolean;
		readonly canNavigateFn: () => boolean;
		readonly onSelectFn: () => void;
		readonly variant?: "menu" | "bar";
	}
}

export const SectionLink = ({
	defaultTitle,
	destination = "form",
	create,
	itemUid,
	projectId,
	resourceUid,
	section,
	enabled,
	canNavigateFn,
	onSelectFn,
	variant = "menu",
}: SectionLink.Props) => {
	const studioEntry = useStudioEntry();

	const label = section.label;
	const Icon = SectionIcons[section.id];
	return (
		<LinkButtonLink
			data-action={`${destination === "form" ? "edit" : "open"} item ${itemUid} ${section.id}`}
			from={studioEntry}
			to={
				destination === "detail"
					? "./items/$itemUid/detail/$sectionId"
					: "./items/$itemUid/form/$sectionId"
			}
			params={{
				projectId,
				itemUid,
				sectionId: section.id,
			}}
			search={{
				...(defaultTitle === undefined
					? {}
					: {
							defaultTitle,
						}),
				...(create === undefined
					? {}
					: {
							create,
						}),
				...(resourceUid === undefined
					? {}
					: {
							resourceUid,
						}),
			}}
			activeProps={activeProps}
			inactiveProps={inactiveProps}
			disabled={!enabled}
			onClick={(event) => {
				if (!canNavigateFn()) {
					event.preventDefault();
					return;
				}
				onSelectFn();
			}}
			className={`${sectionLinkClassName} group/section gap-2.5 data-[ui-variant=menu]:flex data-[ui-variant=menu]:w-full data-[ui-variant=menu]:rounded-lg data-[ui-variant=menu]:px-3 data-[ui-variant=menu]:py-2.5`}
			{...readDataUiFn({
				dataUi: "StudioItemSectionLink",
				state: {
					variant,
				},
			})}
		>
			<Icon className="size-4 shrink-0 text-accent" />
			<span className="min-w-0 flex-1 text-left">
				<ShortcutLabel
					label={label}
					shortcut={section.shortcut}
				/>
			</span>
			{section.shortcut === undefined ? null : (
				<kbd className="ml-3 shrink-0 font-sans text-xs text-muted group-data-[ui-variant=bar]/section:hidden">
					{formatForDisplay({
						key: section.shortcut,
					})}
				</kbd>
			)}
		</LinkButtonLink>
	);
};
