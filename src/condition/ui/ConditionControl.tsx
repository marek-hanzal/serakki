import { useContext, type ReactNode } from "react";
import { GitBranch } from "lucide-react";
import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { ConditionFields } from "~/condition/ui/ConditionFields";
import { RuleSummary } from "~/rule/ui/RuleSummary";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioClearButton } from "~/studio-control/ui/StudioClearButton";

interface ConditionControlBaseProps {
	readonly label: string;
	readonly description?: ReactNode;
	readonly error?: string;
	readonly onBlurFn?: () => void;
	readonly initialOpen?: boolean;
	readonly triggerHidden?: boolean;
}

type ConditionControlProps = ConditionControlBaseProps &
	(
		| {
				readonly optional?: false;
				readonly value: IdSchema.Type;
				readonly onChangeFn: (conditionUid: IdSchema.Type) => void;
		  }
		| {
				readonly optional: true;
				readonly value: IdSchema.Type | undefined;
				readonly onChangeFn: (conditionUid: IdSchema.Type | undefined) => void;
		  }
	);

/** The selected definition remains controlled by its owner's central registry. */
const ConditionEditor = ({ value }: { readonly value: ConditionSchema.Type }) => {
	const { selfItem, onConditionChangeFn, selection } = useLineAuthoring();
	const issues = useFormValidationIssues(value);
	return (
		<ConditionFields
			value={value}
			ownerItem={selfItem}
			ruleSetUid={selection.ruleSetUid}
			validationIssues={issues}
			onChangeFn={(next) => onConditionChangeFn?.(next)}
		/>
	);
};

/** A consumer opens the shared Conditions list, then the chosen definition one pane further. */
export const ConditionControl = (props: ConditionControlProps) => {
	const {
		label,
		description,
		value,
		error,
		onBlurFn,
		onChangeFn,
		initialOpen,
		triggerHidden = false,
		optional = false,
	} = props;
	const panels = useContext(StudioFormPanelsContext);
	const {
		definitions: { conditions },
		selfItem,
		onConditionChangeFn,
	} = useLineAuthoring();
	const selectedIndex = conditions.findIndex(({ uid }) => uid === value);
	const selected = conditions[selectedIndex];
	return (
		<div
			hidden={triggerHidden}
			onBlur={onBlurFn}
			data-ui="ConditionControl"
		>
			<StudioValueField
				as="fieldset"
				label={label}
				description={description}
				error={error}
				required={!optional}
			>
				<div className="flex min-w-0 items-center gap-3">
					<div className="min-w-0 flex-1">
						<StudioCollectionSelector
							label="Conditions"
							dataUi="ConditionCollection"
							panel={
								panels === undefined
									? undefined
									: {
											title: "Conditions",
											entryTitle: "Condition",
											openLabel:
												selected?.title ||
												(optional && value === undefined
													? "No condition"
													: "Choose a Condition"),
											openAction: `edit condition ${label.toLowerCase()}`,
											createLabel: "Create condition",
											icon: GitBranch,
											initialOpen,
										}
							}
							count={conditions.length}
							selectedIndex={selectedIndex < 0 ? undefined : selectedIndex}
							itemLabelFn={(index) => conditions[index].title || "Unnamed Condition"}
							itemSearchTermsFn={(index) => [
								conditions[index].uid,
							]}
							renderItemContentFn={(index, title) => (
								<div className="grid min-w-0 flex-1 gap-2">
									<span className="flex min-w-0 items-center gap-2 font-semibold text-foreground">
										<GitBranch className="size-4 shrink-0 text-accent" />
										{title}
									</span>
									<RuleSummary
										ownerItem={selfItem}
										condition={conditions[index]}
										wrap
									/>
								</div>
							)}
							onAddFn={
								onConditionChangeFn === undefined
									? undefined
									: () => {
											const uid = RendererRuntime.runSync(
												Effect.flatMap(
													RuntimeIdentityFx,
													(identityFx) => identityFx,
												),
											);
											onConditionChangeFn({
												uid,
												title: "",
												ruleSets: [],
											});
											onChangeFn(uid);
										}
							}
							onSelectedIndexChangeFn={(index) => {
								const condition = conditions[index];
								if (condition !== undefined) onChangeFn(condition.uid);
							}}
						>
							{(index) => <ConditionEditor value={conditions[index]} />}
						</StudioCollectionSelector>
					</div>
					{optional && value !== undefined ? (
						<StudioClearButton
							data-action={`clear condition ${label.toLowerCase()}`}
							onClick={() => {
								if (props.optional) props.onChangeFn(undefined);
							}}
						/>
					) : null}
				</div>
			</StudioValueField>
		</div>
	);
};
