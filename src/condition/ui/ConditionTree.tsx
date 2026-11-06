import { Fragment } from "react";
import { ArrowRight, ArrowLeft, GitBranch } from "lucide-react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readRuleIconFn, readRuleLabelFn } from "~/rule/ui/RuleFields";
import { readRuleSentenceFn } from "~/rule/ui/RuleSummary";
import { StudioCollectionActions } from "~/studio-control/ui/StudioCollectionActions";
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { Button } from "~/ui/ui/Button";
import { LinkButton } from "~/ui/ui/LinkButton";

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

export const ConditionTree = ({
	rows,
	ownerItem,
	selectedIndex,
	onEditFn,
	onActionFn,
	onJoinFn,
}: {
	readonly rows: readonly readConditionNodesFn.Entry[];
	readonly ownerItem?: ConditionTree.OwnerItem;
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
				const label = node.type === "group" ? node.title || "Group" : readRuleLabelFn(node);
				const Icon = node.type === "group" ? GitBranch : readRuleIconFn(node);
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
								<LinkButton
									data-action={`change ${parent.operator} group operator`}
									title={`Join this group with ${parent.operator === "and" ? "OR" : "AND"}`}
									className="min-h-0 px-3 text-xs uppercase"
									onClick={() => onJoinFn(parent)}
								>
									{parent.operator}
								</LinkButton>
							</div>
						)}
						{rootEmpty ? (
							<p className="px-2 py-4 text-sm text-muted">Create a rule to start.</p>
						) : null}
						{rootGroup && !rootEmpty ? (
							<div className="flex items-center gap-2">
								<LinkButton
									data-action="negate whole condition"
									title="Negate the whole Condition"
									{...readDataUiFn({
										dataUi: "ConditionNegation",
										state: {
											active: group.not === true,
										},
									})}
									className="min-h-0 text-xs data-[ui-active=false]:text-muted data-[ui-active=false]:no-underline"
									onClick={() => onActionFn(rowIndex, "negate")}
								>
									NOT
								</LinkButton>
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
									<div className="flex min-w-0 items-start gap-1">
										<LinkButton
											data-action="negate condition row"
											title="Negate this rule or group"
											{...readDataUiFn({
												dataUi: "ConditionNegation",
												state: {
													active: node.not === true,
												},
											})}
											className="ml-3 mt-3 min-h-0 shrink-0 text-xs data-[ui-active=false]:text-muted data-[ui-active=false]:no-underline"
											onClick={() => onActionFn(rowIndex, "negate")}
										>
											NOT
										</LinkButton>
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
											{
												readRuleSentenceFn(
													{
														...node,
														not: false,
													},
													config,
													ownerItem,
												).content
											}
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
