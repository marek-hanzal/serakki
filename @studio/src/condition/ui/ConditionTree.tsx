// long-file: 295 lines; one Condition tree projection: join connectors, NOT operators and indent controls share each row's depth and indentation offset.
import { Fragment } from "react";
import { ArrowRight, ArrowLeft, GitBranch } from "lucide-react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readRulePresentationFn } from "~studio/rule/fn/readRulePresentationFn";
import { readRuleSentenceFn } from "~studio/rule/ui/readRuleSentenceFn";
import { StudioCollectionActions } from "~studio/studio-control/ui/StudioCollectionActions";
import { StudioIconButton } from "~studio/studio-control/ui/StudioIconButton";
import { InfoTooltip } from "~studio/studio-control/ui/InfoTooltip";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { Button } from "~/primitive/ui/Button";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { Markdown } from "~/primitive/ui/Markdown";

const indentLimit = 2;
const slots = [
	0,
	1,
];

export namespace ConditionTree {
	export type OwnerItem = Pick<ItemSchema.Type, "uid" | "title" | "counters">;
	export type Action = "indent" | "outdent" | "negate" | "duplicate" | "remove" | "up" | "down";
}

const heightFn = (node: ConditionSchema.Node): number =>
	node.type === "group" && node.children.length > 0
		? 1 + Math.max(...node.children.map(heightFn))
		: 0;

const operatorHelp = {
	condition: `**NOT** reverses the result of the whole Condition.

For example, **NOT (warm AND dry)** passes when it's cold, wet, or both.`,
	group: `**NOT** reverses the combined result of this group before it counts toward the enclosing group.

For example, **NOT (warm AND dry)** passes when it's cold, wet, or both.`,
	rule: `**NOT** makes this Rule pass when its check fails.

For example, **NOT In Space: Workshop** passes when the action runs outside the Workshop.`,
	join: `Click to switch between **AND** and **OR** for the entire group.

- **AND** requires every member. **Warm AND dry** requires both.
- **OR** requires at least one member. **Warm OR dry** passes if either or both are true.`,
};

const ConditionOperator = ({
	action,
	active = true,
	className = "",
	help,
	onClickFn,
	operator,
	title,
}: {
	readonly action: string;
	readonly active?: boolean;
	readonly className?: string;
	readonly help: string;
	readonly onClickFn: () => void;
	readonly operator: "not" | ConditionSchema.Group["operator"];
	readonly title: string;
}) => (
	<div className={`flex shrink-0 items-center gap-1 ${className}`}>
		<Button
			data-action={action}
			title={title}
			{...readDataUiFn({
				dataUi: "ConditionOperator",
				state: {
					active,
					size: operator === "not" ? "compact" : "regular",
				},
			})}
			className="min-h-0 rounded-full border-line-strong bg-surface px-2 py-0.5 text-xs leading-4 text-muted uppercase shadow-none hover:border-accent hover:bg-accent/10 hover:text-accent data-[ui-active=true]:border-accent data-[ui-active=true]:bg-accent/15 data-[ui-active=true]:text-accent data-[ui-active=true]:hover:bg-accent/25 data-[ui-size=regular]:min-h-8 data-[ui-size=regular]:min-w-16 data-[ui-size=regular]:px-4 data-[ui-size=regular]:text-sm"
			onClick={onClickFn}
		>
			{operator}
		</Button>
		<InfoTooltip
			content={<Markdown className="max-w-72 gap-1 text-xs leading-5">{help}</Markdown>}
		/>
	</div>
);

export const ConditionTree = ({
	rows,
	selectedIndex,
	onEditFn,
	onActionFn,
	onJoinFn,
}: {
	readonly rows: readonly readConditionNodesFn.Entry[];
	readonly selectedIndex: number | undefined;
	readonly onEditFn: (index: number) => void;
	readonly onActionFn: (index: number, action: ConditionTree.Action) => void;
	readonly onJoinFn: (group: ConditionSchema.Group) => void;
}) => {
	const { config } = useStudioProject();
	return (
		<div
			className="grid min-w-0 gap-2"
			data-ui="ConditionTree"
		>
			{rows.map(({ node, parent, path, index }, rowIndex) => {
				const group = node.type === "group" ? node : undefined;
				const rootGroup = group !== undefined && parent === undefined;
				const depth = Math.max(0, (path.length - 3) / 2);
				const offset = Math.min(indentLimit, depth);
				const label =
					node.type === "group"
						? node.title || "Group"
						: readRulePresentationFn(node).label;
				const Icon = node.type === "group" ? GitBranch : readRulePresentationFn(node).icon;
				const rootEmpty = rootGroup && group.children.length === 0;
				const canIndent = depth < indentLimit && depth + heightFn(node) < indentLimit;
				return (
					<Fragment key={group?.uid ?? path.join(".")}>
						{parent === undefined || index === 0 ? null : (
							<div
								className="flex items-center"
								{...readDataUiFn({
									dataUi: "ConditionConnector",
									state: {
										depth,
									},
								})}
								style={{
									marginLeft: Math.min(8, depth - offset) * 16,
								}}
							>
								{slots.slice(0, offset).map((slot) => (
									<span
										key={slot}
										className="w-10 shrink-0"
									/>
								))}
								<div className="flex min-w-0 flex-1 justify-center">
									<ConditionOperator
										action={`change ${parent.operator} group operator`}
										help={operatorHelp.join}
										operator={parent.operator}
										title={`Change this group to ${parent.operator === "and" ? "OR" : "AND"}`}
										onClickFn={() => onJoinFn(parent)}
									/>
								</div>
								{slots.slice(offset).map((slot) => (
									<span
										key={slot}
										className="w-10 shrink-0"
									/>
								))}
							</div>
						)}
						{rootEmpty ? (
							<p className="px-2 py-4 text-sm text-muted">Create a rule to start.</p>
						) : null}
						{rootGroup && !rootEmpty ? (
							<div className="flex items-center gap-2">
								<ConditionOperator
									action="negate whole condition"
									active={group.not === true}
									help={operatorHelp.condition}
									operator="not"
									title="Negate the whole Condition"
									onClickFn={() => onActionFn(rowIndex, "negate")}
								/>
								{group.title === "" ? null : (
									<LinkButton
										data-action="edit root group"
										onClick={() => onEditFn(rowIndex)}
									>
										{group.title}
									</LinkButton>
								)}
							</div>
						) : null}
						{rootGroup ? null : (
							<div
								className="flex min-w-0 items-stretch"
								{...readDataUiFn({
									dataUi: "ConditionTreeRow",
									state: {
										depth,
										kind: group === undefined ? "rule" : "group",
									},
								})}
								style={{
									marginLeft: Math.min(8, depth - offset) * 16,
								}}
							>
								{slots.slice(0, offset).map((slot) => (
									<StudioIconButton
										key={slot}
										data-action="outdent condition row"
										title="Outdent one level"
										className="size-10 self-center rounded-md border border-line text-accent disabled:border-transparent"
										disabled={slot !== offset - 1}
										onClick={() => onActionFn(rowIndex, "outdent")}
									>
										{slot === offset - 1 ? (
											<ArrowLeft className="size-4" />
										) : null}
									</StudioIconButton>
								))}
								<div
									className="grid min-w-0 flex-1 gap-0.5 rounded-lg border border-line data-[ui-selected=true]:border-accent data-[ui-selected=true]:bg-selection"
									{...readDataUiFn({
										dataUi: "ConditionTreeCard",
										state: {
											selected: selectedIndex === rowIndex,
										},
									})}
								>
									<div className="flex min-w-0 items-center gap-1">
										<ConditionOperator
											action="negate condition row"
											active={node.not === true}
											className="ml-3"
											help={
												group === undefined
													? operatorHelp.rule
													: operatorHelp.group
											}
											operator="not"
											title={
												group === undefined
													? "Negate this Rule"
													: "Negate this group"
											}
											onClickFn={() => onActionFn(rowIndex, "negate")}
										/>
										<Button
											data-action={`edit ${label.toLowerCase()}`}
											className="min-w-0 flex-1 justify-start gap-2 border-0 bg-transparent p-2 text-left shadow-none hover:bg-transparent"
											onClick={() => onEditFn(rowIndex)}
										>
											<Icon className="size-4 shrink-0 text-accent" />
											<span className="min-w-0 whitespace-normal">
												{label}
											</span>
										</Button>
									</div>
									{node.type === "group" ? null : (
										<p className="px-3 text-sm text-muted [overflow-wrap:anywhere]">
											{readRuleSentenceFn(
												{
													...node,
													not: false,
												},
												config,
											)}
										</p>
									)}
									<div className="justify-self-end">
										<StudioCollectionActions
											index={index}
											count={parent?.children.length ?? 1}
											onDuplicateFn={() => onActionFn(rowIndex, "duplicate")}
											onRemoveFn={() => onActionFn(rowIndex, "remove")}
											onMoveFn={(direction) =>
												onActionFn(
													rowIndex,
													direction === -1 ? "up" : "down",
												)
											}
											removeAvailable
										/>
									</div>
								</div>
								{slots.slice(offset).map((slot) => (
									<StudioIconButton
										key={slot}
										data-action="indent condition row"
										title="Indent one level"
										className="size-10 self-center rounded-md border border-line text-accent disabled:border-transparent"
										disabled={slot !== offset || !canIndent}
										onClick={() => onActionFn(rowIndex, "indent")}
									>
										{slot === offset && canIndent ? (
											<ArrowRight className="size-4" />
										) : null}
									</StudioIconButton>
								))}
							</div>
						)}
					</Fragment>
				);
			})}
		</div>
	);
};
