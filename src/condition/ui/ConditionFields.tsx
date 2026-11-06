import { useContext, useLayoutEffect, useRef, useState } from "react";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { GitBranch } from "lucide-react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { editConditionTreeFn } from "~/condition/fn/editConditionTreeFn";
import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { ConditionTree } from "~/condition/ui/ConditionTree";
import { readSelfCounterChoicesFn } from "~/counter/fn/readSelfCounterChoicesFn";
import { readItemConditionSubjectsFn } from "~/item-definition/fn/readItemConditionSubjectsFn";
import { readItemAuthoringPopulationFn } from "~/item-authoring/fn/readItemAuthoringPopulationFn";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import {
	RuleFields,
	readRuleAddOptionsFn,
	readRuleLabelFn,
	readRuleQueryModeFn,
} from "~/rule/ui/RuleFields";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioAddChoiceOptions } from "~/studio-control/ui/StudioAddChoiceOptions";
import { StudioAddChoice } from "~/studio-control/ui/StudioAddChoice";
import { StudioCollectionPanel } from "~/studio-control/ui/StudioCollectionPanel";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";

const freshUidFn = () =>
	RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));

const selectionFn = (node: ConditionSchema.Node, keys: WeakMap<RuleSchema.Type, object>) =>
	node.type === "group" ? node.uid : (keys.get(node) ?? node);

const copyNodeFn = (
	node: ConditionSchema.Node,
	queryModes: WeakMap<RuleSchema.Type, RuleFields.QueryMode>,
): ConditionSchema.Node => {
	if (node.type === "group")
		return {
			...node,
			uid: freshUidFn(),
			children: node.children.map((child) => copyNodeFn(child, queryModes)),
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
	initialOpen,
	openLabel = "View rules",
	openAction = "open condition rules",
	onChangeFn,
}: {
	readonly value?: ConditionSchema.Type;
	readonly initialOpen?: boolean;
	readonly openLabel?: string;
	readonly openAction?: string;
	readonly ownerItem?: ConditionTree.OwnerItem;
	readonly ruleSetUid?: string;
	readonly validationIssues: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (value: ConditionSchema.Type) => void;
}) => {
	const panels = useContext(StudioFormPanelsContext);
	const { config } = useStudioProject();
	const { submissionAttempts, conditionRuleKeys, selfItem } = useLineAuthoring();
	const localKeys = useRef(new WeakMap<RuleSchema.Type, object>());
	const keys = conditionRuleKeys ?? localKeys.current;
	const [selected, setSelectedFn] = useState<string | object | undefined>(ruleSetUid);
	const [visit, setVisitFn] = useState(0);
	const queryModes = useRef(new WeakMap<RuleSchema.Type, RuleFields.QueryMode>());
	const handledAttempt = useRef<number | undefined>(undefined);
	const rows = value === undefined ? [] : readConditionNodesFn(value.root);
	const selfCounters =
		value !== undefined &&
		selfItem !== undefined &&
		rows.some(({ node }) => node.type === "counter")
			? readSelfCounterChoicesFn(
					readItemConditionSubjectsFn({
						item: selfItem,
						items: readItemAuthoringPopulationFn(config.itemById.values(), selfItem),
						conditionUid: value.uid,
					}),
				)
			: undefined;
	const firstIssue = validationIssues[0];
	const issueIndex = rows.findLastIndex(({ path }) =>
		path.every((segment, index) => firstIssue?.path[index] === segment),
	);
	const focusRequest =
		issueIndex >= 0
			? {
					index: issueIndex,
					attempt: submissionAttempts,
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
	const onActionFn = (index: number, action: ConditionTree.Action) => {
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
					node: copyNodeFn(node, queryModes.current),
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

	const addOptions = readRuleAddOptionsFn(
		(rule, mode) => {
			if (mode !== undefined) queryModes.current.set(rule, mode);
			if (value === undefined) {
				onChangeFn({
					uid: freshUidFn(),
					title: readRuleLabelFn(rule, mode),
					root: rule,
				});
			} else {
				changeAtFn([], {
					type: "append",
					rule,
					uid: freshUidFn(),
				});
			}
			selectFn(rule);
		},
		ownerItem === undefined ? "space" : "item",
	);
	const treeFn = (onEditFn: (index: number) => void, canNavigateFn?: () => boolean) => (
		<ConditionTree
			rows={rows}
			selfCounters={selfCounters?.counters}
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
					onChooseFn={(option) => {
						if (!canNavigateFn()) return;
						onEditFn(0);
						option.onSelectFn();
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
			<StudioFormCard>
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
						selfCounters={selfCounters}
						queryMode={queryModes.current.get(node) ?? readRuleQueryModeFn(node)}
						validationIssues={issues}
						onChangeFn={(rule) => replaceFn(entry, rule)}
					/>
				)}
			</StudioFormCard>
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
							node.type === "group" ? node.title || "Group" : readRuleLabelFn(node),
					}))}
					appendOptions={addOptions}
					addChoiceTitle="Add a Rule"
					focusRequest={focusRequest}
					error={readStudioFormValidationErrorFn(validationIssues, "root")}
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
