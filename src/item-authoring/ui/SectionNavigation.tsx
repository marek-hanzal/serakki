import { FloatingPortal } from "@floating-ui/react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import {
	ChevronDown,
	Compass,
	GitBranch,
	Package,
	Palette,
	Zap,
	type LucideIcon,
} from "lucide-react";
import { useCallback, useLayoutEffect, useState } from "react";
import { match } from "ts-pattern";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import type { SectionDescriptor } from "~/item-authoring/type/SectionDescriptor";
import type { SectionId } from "~/item-authoring/type/SectionId";
import { SectionLink } from "~/item-authoring/ui/SectionLink";
import { ModalStyle } from "~/ui/constant/ModalStyle";
import { sectionLinkClassName } from "~/ui/constant/sectionLinkClassName";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { LinkButton } from "~/ui/ui/LinkButton";
import { useHoverMenuController } from "~/ui/ui/useHoverMenuController";

const SectionGroups = [
	{
		id: "item",
		label: "Item",
		icon: Package,
		sections: [
			"identity",
			"notes",
			"delete",
		],
	},
	{
		id: "visuals",
		label: "Visuals",
		icon: Palette,
		sections: [
			"artwork",
			"lighting",
		],
	},
	{
		id: "logic",
		label: "Logic",
		icon: GitBranch,
		sections: [
			"rulesets",
			"conditions",
			"influences",
			"counters",
			"moves",
			"lines",
		],
	},
	{
		id: "behavior",
		label: "Behavior",
		icon: Zap,
		sections: [
			"apply",
			"receive",
			"production",
			"interval",
			"lifetime",
			"reactions",
		],
	},
	{
		id: "explore",
		label: "Explore",
		icon: Compass,
		sections: [
			"groups",
			"diagnostics",
			"chain",
			"paths",
			"connections",
		],
	},
] as const satisfies ReadonlyArray<{
	readonly id: string;
	readonly label: string;
	readonly icon: LucideIcon;
	readonly sections: readonly SectionId[];
}>;

type GroupId = (typeof SectionGroups)[number]["id"];
type LinkProps = Omit<
	SectionLink.Props,
	"section" | "enabled" | "canNavigateFn" | "onSelectFn" | "variant"
>;

const SectionGroup = ({
	group,
	sections,
	sectionId,
	linkProps,
	enabled,
	open,
	canNavigateFn,
	onOpenChangeFn,
}: {
	readonly group: (typeof SectionGroups)[number];
	readonly sections: readonly SectionDescriptor[];
	readonly sectionId: SectionId;
	readonly linkProps: LinkProps;
	readonly enabled: boolean;
	readonly open: boolean;
	readonly canNavigateFn: () => boolean;
	readonly onOpenChangeFn: (id: GroupId, open: boolean) => void;
}) => {
	const changeOpenFn = useCallback(
		(nextOpen: boolean) => onOpenChangeFn(group.id, nextOpen),
		[
			group.id,
			onOpenChangeFn,
		],
	);
	const menu = useHoverMenuController({
		enabled,
		open,
		onOpenChangeFn: changeOpenFn,
	});
	const Icon = group.icon;
	return (
		<>
			<LinkButton
				{...menu.getReferencePropsFn()}
				ref={menu.referenceRefFn}
				data-action={`open item section group ${group.id}`}
				disabled={!enabled}
				className={`${sectionLinkClassName} gap-1.5 data-[ui-open=true]:bg-accent/10 data-[ui-open=true]:text-accent`}
				data-section-group={group.id}
				{...readDataUiFn({
					dataUi: "StudioItemSectionGroup",
					state: {
						selected: sections.some(({ id }) => id === sectionId),
						open,
					},
				})}
			>
				<Icon className="size-4 shrink-0 text-accent" />
				{group.label}
				<ChevronDown className="size-3" />
			</LinkButton>
			{open ? (
				<FloatingPortal>
					<div
						ref={menu.menuRefFn}
						{...menu.getFloatingPropsFn()}
						style={menu.floatingStyles}
						className={`${ModalStyle.panel} z-40 grid w-64 max-w-[calc(100vw-1rem)] gap-1 overflow-y-auto overscroll-contain p-2`}
						data-ui="StudioItemSectionMenu"
						data-section-group={group.id}
					>
						{sections.map((section) => (
							<SectionLink
								{...linkProps}
								key={section.id}
								section={section}
								enabled={enabled}
								canNavigateFn={canNavigateFn}
								onSelectFn={() => changeOpenFn(false)}
							/>
						))}
					</div>
				</FloatingPortal>
			) : null}
		</>
	);
};

/** Groups existing section routes without taking ownership of shortcuts or the Item draft. */
export const SectionNavigation = ({
	sections,
	sectionId,
	...linkProps
}: LinkProps & {
	readonly sections: readonly SectionDescriptor[];
	readonly sectionId: SectionId;
}) => {
	const navigation = useStudioShellNavigation();
	const router = useRouter();
	const { projectId, itemUid } = linkProps;
	const ownsTargetFn = useCallback(
		() =>
			router.matchRoutes(router.state.location).some((route) =>
				match(route.params)
					.with(
						{
							projectId,
							itemUid,
						},
						() => true,
					)
					.otherwise(() => false),
			),
		[
			router,
			projectId,
			itemUid,
		],
	);
	const currentTarget = useRouterState({
		select: () => ownsTargetFn(),
	});
	const visitKey = useRouterState({
		select: (state) => state.location.state.__TSR_key,
	});
	const enabled = navigation.enabled && currentTarget;
	const [openGroup, setOpenGroupFn] = useState<GroupId>();
	useLayoutEffect(
		() => setOpenGroupFn(undefined),
		[
			projectId,
			itemUid,
			visitKey,
			enabled,
		],
	);
	const canNavigateFn = useCallback(
		() =>
			navigation.canNavigateFn() &&
			ownsTargetFn() &&
			router.state.location.state.__TSR_key === visitKey,
		[
			navigation.canNavigateFn,
			ownsTargetFn,
			router,
			visitKey,
		],
	);
	const changeOpenGroupFn = useCallback(
		(id: GroupId, open: boolean) => {
			if (open && (!enabled || !canNavigateFn())) return;
			setOpenGroupFn((current) => {
				if (open) return id;
				return current === id ? undefined : current;
			});
		},
		[
			enabled,
			canNavigateFn,
		],
	);
	return (
		<div
			className="flex items-center gap-1"
			data-ui="StudioItemSectionNavigation"
		>
			{SectionGroups.map((group) => {
				const entries = group.sections.flatMap((id) => {
					const section = sections.find((candidate) => candidate.id === id);
					return section === undefined
						? []
						: [
								section,
							];
				});
				if (entries.length === 0) return null;
				if (entries.length === 1)
					return (
						<SectionLink
							{...linkProps}
							key={`${itemUid}:${group.id}`}
							section={entries[0]}
							variant="bar"
							enabled={enabled}
							canNavigateFn={canNavigateFn}
							onSelectFn={() => setOpenGroupFn(undefined)}
						/>
					);
				return (
					<SectionGroup
						key={`${itemUid}:${group.id}`}
						group={group}
						sections={entries}
						sectionId={sectionId}
						linkProps={linkProps}
						enabled={enabled}
						open={enabled && openGroup === group.id}
						canNavigateFn={canNavigateFn}
						onOpenChangeFn={changeOpenGroupFn}
					/>
				);
			})}
		</div>
	);
};
