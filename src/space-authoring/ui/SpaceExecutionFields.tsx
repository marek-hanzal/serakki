import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { Effect } from "effect";
import type { ReactNode } from "react";
import { match } from "ts-pattern";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import type { SpaceDraft } from "~/space-authoring/type/SpaceDraft";
import type { SpaceSection } from "~/space-authoring/type/SpaceSection";
import { LineFields } from "~/production-authoring/ui/LineFields";
import { LineReferencesControl } from "~/production-authoring/ui/LineReferencesControl";
import { createLineFn } from "~/production-authoring/fn/createLineFn";
import { ConditionFields } from "~/condition/ui/ConditionFields";
import { RuleSetFields } from "~/ruleset/ui/RuleSetFields";
import { ReactionFields } from "~/reaction/ui/ReactionFields";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioCapabilityStatus } from "~/studio-control/ui/StudioCapabilityStatus";
import { Button } from "~/ui/ui/Button";
import { readConstantConditionUidFn } from "~/condition/fn/readConstantConditionUidFn";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";
import { Clock, Hourglass } from "lucide-react";

const DefinitionsCollection = <
	Row extends {
		readonly uid: string;
		readonly title: string;
	},
>({
	label,
	values,
	initialUid,
	createFn,
	onChangeFn,
	children,
}: {
	readonly label: string;
	readonly values: readonly Row[];
	readonly initialUid?: string;
	readonly createFn: (uid: string) => Row;
	readonly onChangeFn: (values: Row[]) => void;
	readonly children: (value: Row, index: number) => ReactNode;
}) => (
	<StudioCollectionSelector
		label={label}
		dataUi={`Space${label}Collection`}
		navigationCard
		count={values.length}
		initialSelectedIndex={Math.max(
			0,
			values.findIndex(({ uid }) => uid === initialUid),
		)}
		itemLabelFn={(index) => values[index].title || `${label} ${index + 1}`}
		itemSearchTermsFn={(index) => [
			values[index].uid,
		]}
		onAddFn={() =>
			onChangeFn([
				...values,
				createFn(
					RendererRuntime.runSync(
						Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx),
					),
				),
			])
		}
		onDuplicateFn={(index) =>
			onChangeFn([
				...values.slice(0, index + 1),
				{
					...structuredClone(values[index]),
					uid: RendererRuntime.runSync(
						Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx),
					),
					title: `${values[index].title} (copy)`,
				},
				...values.slice(index + 1),
			])
		}
		onMoveFn={(from, to) =>
			onChangeFn(
				editStudioCollectionFn(values, {
					type: "move",
					from,
					to,
				}),
			)
		}
		onRemoveFn={(index) => onChangeFn(values.filter((_, position) => position !== index))}
	>
		{(index) => children(values[index], index)}
	</StudioCollectionSelector>
);

/** Space uses the same controlled definitions, schedules and weighted pools as Item authoring. */
export const SpaceExecutionFields = ({
	value,
	section,
	onChangeFn,
}: {
	readonly value: SpaceDraft;
	readonly section: SpaceSection;
	readonly onChangeFn: (value: SpaceDraft) => void;
}) => {
	const issues = useFormValidationIssues(value);
	const { selection } = useLineAuthoring();
	return match(section)
		.with("lines", () => (
			<DefinitionsCollection
				label="Lines"
				values={value.lines}
				initialUid={selection.lineUid}
				createFn={(uid) => createLineFn("", "", uid, value)}
				onChangeFn={(lines) =>
					onChangeFn({
						...value,
						lines,
					})
				}
			>
				{(line, index) => (
					<LineFields
						value={line}
						name={`lines[${index}]`}
						label={null}
						onChangeFn={(next) =>
							onChangeFn({
								...value,
								lines: value.lines.map((line, position) =>
									position === index ? next : line,
								),
							})
						}
					/>
				)}
			</DefinitionsCollection>
		))
		.with("rulesets", () => (
			<DefinitionsCollection
				label="RuleSets"
				values={value.ruleSets}
				initialUid={selection.ruleSetUid}
				createFn={(uid) => ({
					uid,
					title: "",
					rules: [],
				})}
				onChangeFn={(ruleSets) =>
					onChangeFn({
						...value,
						ruleSets,
					})
				}
			>
				{(ruleSet, index) => (
					<RuleSetFields
						value={ruleSet}
						validationIssues={readStudioFormValidationIssuesFn(issues, [
							"ruleSets",
							index,
						])}
						onChangeFn={(next) =>
							onChangeFn({
								...value,
								ruleSets: value.ruleSets.map((set, position) =>
									position === index ? next : set,
								),
							})
						}
					/>
				)}
			</DefinitionsCollection>
		))
		.with("conditions", () => (
			<DefinitionsCollection
				label="Conditions"
				values={value.conditions}
				initialUid={selection.conditionUid}
				createFn={(uid) => ({
					uid,
					title: "",
					ruleSets: [],
				})}
				onChangeFn={(conditions) =>
					onChangeFn({
						...value,
						conditions,
					})
				}
			>
				{(condition, index) => (
					<ConditionFields
						value={condition}
						ruleSets={value.ruleSets}
						validationIssues={readStudioFormValidationIssuesFn(issues, [
							"conditions",
							index,
						])}
						onChangeFn={(next) =>
							onChangeFn({
								...value,
								conditions: value.conditions.map((condition, position) =>
									position === index ? next : condition,
								),
							})
						}
					/>
				)}
			</DefinitionsCollection>
		))
		.with("reactions", () => (
			<DefinitionsCollection
				label="Reactions"
				values={value.reactions ?? []}
				initialUid={selection.reactionUid}
				createFn={(uid) => ({
					uid,
					title: "",
					conditionUid: readConstantConditionUidFn(true, value) ?? "",
					lines: [],
				})}
				onChangeFn={(reactions) =>
					onChangeFn({
						...value,
						reactions: reactions.length === 0 ? undefined : reactions,
					})
				}
			>
				{(reaction, index) => (
					<ReactionFields
						value={reaction}
						lines={value.lines}
						validationIssues={readStudioFormValidationIssuesFn(issues, [
							"reactions",
							index,
						])}
						onChangeFn={(next) =>
							onChangeFn({
								...value,
								reactions: (value.reactions ?? []).map((reaction, position) =>
									position === index ? next : reaction,
								),
							})
						}
					/>
				)}
			</DefinitionsCollection>
		))
		.with("interval", "lifetime", (type) => {
			const timer = value[type];
			const lifetime = type === "lifetime";
			if (timer === undefined)
				return (
					<StudioCapabilityStatus
						icon={lifetime ? Hourglass : Clock}
						title={`No ${lifetime ? "Lifetime" : "Interval"} configured`}
						summary={
							lifetime
								? "One countdown and one attempt; the Space remains active."
								: "Periodic attempts from this exact instance, including offscreen."
						}
						actionLabel="Enable"
						onEnableFn={() =>
							onChangeFn({
								...value,
								[type]: lifetime
									? {
											durationMs: 1000,
											lines: [],
										}
									: {
											intervalMs: 1000,
											lines: [],
										},
							})
						}
					/>
				);
			return (
				<div className="grid gap-4">
					<StudioFormCard>
						<StudioNumberControl
							label="Duration (seconds)"
							min={0.1}
							step={0.1}
							value={
								(lifetime
									? (value.lifetime?.durationMs ?? 0)
									: (value.interval?.intervalMs ?? 0)) / 1000
							}
							description={
								lifetime
									? "Attempt once at zero. Missing inputs or blocked Outcomes consume the event; reaching zero does not destroy the Space."
									: "Each pulse attempts once. Missing inputs or blocked Outcomes skip the pulse without spending inputs."
							}
							onChangeFn={(seconds) =>
								onChangeFn(
									lifetime
										? {
												...value,
												lifetime: {
													...value.lifetime,
													lines: timer.lines,
													durationMs: Math.round(seconds * 1000),
												},
											}
										: {
												...value,
												interval: {
													...value.interval,
													lines: timer.lines,
													intervalMs: Math.round(seconds * 1000),
												},
											},
								)
							}
						/>
						<Button
							data-action={`disable space ${type}`}
							onClick={() =>
								onChangeFn({
									...value,
									[type]: undefined,
								})
							}
						>
							Disable {lifetime ? "Lifetime" : "Interval"}
						</Button>
					</StudioFormCard>
					<LineReferencesControl
						value={timer.lines}
						lines={value.lines}
						onChangeFn={(lines) =>
							onChangeFn(
								lifetime
									? {
											...value,
											lifetime: {
												durationMs: value.lifetime?.durationMs ?? 1000,
												lines,
											},
										}
									: {
											...value,
											interval: {
												intervalMs: value.interval?.intervalMs ?? 1000,
												lines,
											},
										},
							)
						}
					/>
				</div>
			);
		})
		.otherwise(() => null);
};
