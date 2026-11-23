// long-file: 386 lines; one Condition editing session: selection, remembered count aliases, UID reservations and tree edits share the draft and its Rule identity keys.
import type { z } from "zod";
import { GitBranch } from "lucide-react";
import { useContext, useLayoutEffect, useRef, useState } from "react";
import { match } from "ts-pattern";
import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import { useStudioUidCreation } from "~studio/authoring-session/ui/useStudioUidCreation";
import { editConditionTreeFn } from "~studio/condition/fn/editConditionTreeFn";
import { ConditionTree } from "~studio/condition/ui/ConditionTree";
import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";
import { readRuleQueryModeFn } from "~studio/rule/fn/readRuleQueryModeFn";
import { RuleFields } from "~studio/rule/ui/RuleFields";
import { readRuleAddOptionsFn } from "~studio/rule/ui/readRuleAddOptionsFn";
import { readRulePresentationFn } from "~studio/rule/fn/readRulePresentationFn";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { readStudioFormValidationIssuesFn } from "~studio/studio-control/fn/readStudioFormValidationIssuesFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";
import { StudioAddChoice } from "~studio/studio-control/ui/StudioAddChoice";
import { StudioAddChoiceOptions } from "~studio/studio-control/ui/StudioAddChoiceOptions";
import { StudioCollectionPanel } from "~studio/studio-control/ui/StudioCollectionPanel";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";

const selectionFn = (node: ConditionSchema.Node, keys: WeakMap<RuleSchema.Type, object>) =>
	node.type === "group" ? node.uid : (keys.get(node) ?? node);

const copyNodeFn = (
	node: ConditionSchema.Node,
	queryModes: WeakMap<RuleSchema.Type, readRuleQueryModeFn.QueryMode>,
	freshUidFn: () => number,
): ConditionSchema.Node => {
	if (node.type === "group")
		return {
			...node,
			uid: freshUidFn(),
			children: node.children.map((child) => copyNodeFn(child, queryModes, freshUidFn)),
		};
	const copy = structuredClone(node);
	const mode = queryModes.get(node);
	if (mode !== undefined) queryModes.set(copy, mode);
	return copy;
};

/** The owner draft holds the expression. Editor state only tracks the selected occurrence. */
export const ConditionFields = ({
	value,
	ownerItem,
	ruleSetUid,
	validationIssues,
	submittedIssues,
	initialOpen,
	openLabel = "View rules",
	openAction = "open condition rules",
	onChangeFn,
}: {
	readonly value?: z.infer<typeof ConditionSchema>;
	readonly initialOpen?: boolean;
	readonly openLabel?: string;
	readonly openAction?: string;
	readonly ownerItem?: ConditionTree.OwnerItem;
	readonly ruleSetUid?: number;
	readonly validationIssues: readonly StudioFormValidationIssue[];
	/** The latest Save attempt's issues inside this Condition; only they select a Rule. */
	readonly submittedIssues: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (value: z.infer<typeof ConditionSchema>) => void;
}) => {
	const creation = useStudioUidCreation();
	const currentValue = useRef(value);
	currentValue.current = value;
	const panels = useContext(StudioFormPanelsContext);
	const { submission, conditionRuleKeys } = useLineAuthoring();
	const localKeys = useRef(new WeakMap<RuleSchema.Type, object>());
	const keys = conditionRuleKeys ?? localKeys.current;
	const [selected, setSelectedFn] = useState<number | object | undefined>(ruleSetUid);
	const [visit, setVisitFn] = useState(0);
	const queryModes = useRef(new WeakMap<RuleSchema.Type, readRuleQueryModeFn.QueryMode>());
	const handledAttempt = useRef<number | undefined>(undefined);
	const rows = value === undefined ? [] : readConditionNodesFn(value.root);
	const firstIssue = submittedIssues[0];
	const issueIndex = rows.findLastIndex(({ path }) =>
		path.every((segment, index) => firstIssue?.path[index] === segment),
	);
	const focusRequest =
		issueIndex >= 0
			? {
					index: issueIndex,
					attempt: submission.attempt,
				}
			: undefined;
	const selectFn = (node: ConditionSchema.Node) => {
		const next = selectionFn(node, keys);
		if (next === selected) return;
		setSelectedFn(next);
		setVisitFn((current) => current + 1);
	};
	useLayoutEffect(() => {
		if (focusRequest === undefined || handledAttempt.current === focusRequest.attempt) return;
		handledAttempt.current = focusRequest.attempt;
		selectFn(rows[focusRequest.index].node);
	}, [
		focusRequest,
		rows,
		selectFn,
	]);

	const selectedIndex = rows.findIndex(({ node }) => selectionFn(node, keys) === selected);
	const activeIndex = selectedIndex < 0 ? undefined : selectedIndex;
	const updateFn = (root: ConditionSchema.Node) => {
		if (value !== undefined)
			onChangeFn({
				...value,
				root,
			});
	};
	const changeAtFn = (
		path: readonly (string | number)[],
		edit: Parameters<typeof editConditionTreeFn>[2],
	) => {
		if (value === undefined) return;
		updateFn(
			editConditionTreeFn(
				value.root,
				path.filter((segment) => typeof segment === "number"),
				edit,
			),
		);
	};
	const replaceFn = (entry: readConditionNodesFn.Entry, node: ConditionSchema.Node) => {
		if (entry.node.type !== "group" && node.type !== "group") {
			keys.set(node, keys.get(entry.node) ?? entry.node);
			const mode = queryModes.current.get(entry.node);
			if (mode !== undefined) queryModes.current.set(node, mode);
		}
		if (selectionFn(entry.node, keys) === selected) setSelectedFn(selectionFn(node, keys));
		changeAtFn(entry.path, {
			type: "replace",
			node,
		});
	};
	const applyActionFn = (
		index: number,
		action: ConditionTree.Action,
		freshUidFn: () => number,
	) => {
		const entry = rows[index];
		const { node, path } = entry;
		match(action)
			.with("negate", () =>
				replaceFn(entry, {
					...node,
					not: !node.not,
				}),
			)
			.with("indent", () =>
				changeAtFn(path, {
					type: "indent",
					uid: freshUidFn(),
					rootUid: freshUidFn(),
				}),
			)
			.with("outdent", () => {
				const lifted =
					entry.parent?.not && entry.parent.children.length === 1
						? {
								...node,
								not: !node.not,
							}
						: node;
				if (lifted !== node && lifted.type !== "group" && node.type !== "group") {
					keys.set(lifted, keys.get(node) ?? node);
					const mode = queryModes.current.get(node);
					if (mode !== undefined) queryModes.current.set(lifted, mode);
				}
				changeAtFn(path, {
					type: "outdent",
					uid: freshUidFn(),
					node: lifted,
				});
			})
			.with("duplicate", () =>
				changeAtFn(path, {
					type: "duplicate",
					uid: freshUidFn(),
					node: copyNodeFn(node, queryModes.current, freshUidFn),
				}),
			)
			.with("remove", () =>
				changeAtFn(path, {
					type: "remove",
					uid: freshUidFn(),
				}),
			)
			.with("up", "down", (direction) =>
				changeAtFn(path, {
					type: "move",
					direction: direction === "up" ? -1 : 1,
				}),
			)
			.exhaustive();
	};

	const onActionFn = (index: number, action: ConditionTree.Action) => {
		const count = match(action)
			.with("indent", () => 2)
			.with(
				"duplicate",
				() =>
					1 +
					readConditionNodesFn(rows[index].node).filter(
						({ node }) => node.type === "group",
					).length,
			)
			.with("outdent", "remove", () => 1)
			.with("negate", "up", "down", () => 0)
			.exhaustive();
		if (count === 0)
			return applyActionFn(index, action, () => {
				throw new Error("This Condition edit does not create an identity.");
			});
		void creation.createManyFn(count, (uids) => {
			if (currentValue.current !== value) return;
			const pending = uids.values();
			applyActionFn(index, action, () => {
				const uid = pending.next().value;
				if (uid === undefined)
					throw new Error("Condition edit exhausted its UID reservation.");
				return uid;
			});
		});
	};

	const addOptions = readRuleAddOptionsFn((rule, mode) => {
		return creation.createFn((uid) => {
			if (currentValue.current !== value) return false;
			if (mode !== undefined) queryModes.current.set(rule, mode);
			if (value === undefined)
				onChangeFn({
					uid,
					title: readRulePresentationFn(rule, mode).label,
					root: rule,
				});
			else
				changeAtFn([], {
					type: "append",
					rule,
					uid,
				});
			selectFn(rule);
		});
	});
	const treeFn = (onEditFn: (index: number) => void, canNavigateFn?: () => boolean) => (
		<ConditionTree
			rows={rows}
			selectedIndex={activeIndex}
			onEditFn={onEditFn}
			onActionFn={(index, action) => {
				if (canNavigateFn?.() !== false) onActionFn(index, action);
			}}
			onJoinFn={(group) => {
				if (canNavigateFn?.() === false) return;
				const entry = rows.find(({ node }) => node === group);
				if (entry !== undefined)
					replaceFn(entry, {
						...group,
						operator: group.operator === "and" ? "or" : "and",
					});
			}}
		/>
	);
	const empty =
		rows.length === 0 ||
		(rows.length === 1 && value?.root.type === "group" && value.root.children.length === 0);
	const rowsFn = (onEditFn: (index: number) => void, canNavigateFn: () => boolean) => (
		<div
			className="min-w-0"
			data-ui="ConditionFields"
		>
			{empty ? (
				<StudioAddChoiceOptions
					options={addOptions}
					onChooseFn={async (option) => {
						if (!canNavigateFn()) return;
						const accepted = await option.onSelectFn();
						if (accepted === false || !canNavigateFn()) return;
						onEditFn(0);
					}}
				/>
			) : (
				treeFn(onEditFn, canNavigateFn)
			)}
		</div>
	);
	const fieldsFn = (index: number) => {
		const entry = rows[index];
		const { node, path } = entry;
		const issues = readStudioFormValidationIssuesFn(validationIssues, path);
		return (
			<StudioRootCard dataUi="StudioFormCard">
				{node.type === "group" ? (
					<StudioTextControl
						name={`condition-group-${node.uid}-title`}
						label="Name"
						clearLabel="Clear"
						value={node.title}
						required={false}
						error={readStudioFormValidationErrorFn(issues, "title")}
						onChangeFn={(title) =>
							replaceFn(entry, {
								...node,
								title,
							})
						}
					/>
				) : (
					<RuleFields
						value={node}
						ownerItem={ownerItem}
						queryMode={queryModes.current.get(node) ?? readRuleQueryModeFn(node)}
						validationIssues={issues}
						onChangeFn={(rule) => replaceFn(entry, rule)}
					/>
				)}
			</StudioRootCard>
		);
	};

	return (
		<div
			className="grid min-w-0 gap-4"
			data-ui="ConditionFields"
		>
			{panels === undefined ? (
				<>
					<StudioAddChoice
						data-action="create rule"
						title="Create rule"
						options={addOptions}
					/>
					{treeFn((index) => selectFn(rows[index].node))}
					{activeIndex === undefined ? null : fieldsFn(activeIndex)}
				</>
			) : (
				<StudioCollectionPanel
					content={{
						title: "Rules",
						openLabel,
						openAction,
						entryTitle: "Rule",
						entryTitleFn: (index) =>
							rows[index].node.type === "group" ? "Group" : "Rule",
						createLabel: empty ? undefined : "Create rule",
						icon: GitBranch,
						initialOpen,
						initialOpenToList: ruleSetUid === undefined || activeIndex === undefined,
					}}
					activeIndex={activeIndex}
					selectionKey={visit}
					rowKeys={rows.map(({ path }) => path.join("."))}
					options={rows.map(({ node }, index) => ({
						id: String(index),
						terms: [],
						label:
							node.type === "group"
								? node.title || "Group"
								: readRulePresentationFn(node).label,
					}))}
					appendOptions={addOptions}
					addChoiceTitle="Add a Rule"
					focusRequest={focusRequest}
					error={
						creation.error ?? readStudioFormValidationErrorFn(validationIssues, "root")
					}
					onSelectFn={(index) => {
						if (rows[index] !== undefined) selectFn(rows[index].node);
					}}
					renderRowsFn={rowsFn}
				>
					{fieldsFn}
				</StudioCollectionPanel>
			)}
		</div>
	);
};
