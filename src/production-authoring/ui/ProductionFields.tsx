import { ResourceReferenceControl } from "~/authoring-form/ui/ResourceReferenceControl";
import { EyeOff, List, Star, StarOff } from "lucide-react";
import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { StudioForm } from "~/authoring-form/ui/StudioForm";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { LineFields } from "~/production-authoring/ui/LineFields";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";

const defaultProduction: ProductionDraft.Production = {
	uid: "",
	title: "",
	description: "",
	input: [],
	runtimeMs: 0,
	ui: "default",
	available: undefined,
	runWhile: undefined,
	visible: undefined,
};
const defaultProps: {
	readonly line: ProductionDraft.Line;
	readonly initialOutcomesOpen?: boolean;
	readonly isDefault: boolean;
	readonly onLineChangeFn: (change: LineFields.Change) => void;
	readonly onDefaultChangeFn: (value: boolean) => void;
} = {
	line: defaultProduction,
	isDefault: false,
	onLineChangeFn: () => {
		throw new Error("Production Line handler is missing.");
	},
	onDefaultChangeFn: () => {
		throw new Error("Production Default handler is missing.");
	},
};

/** Edits the timed Line and its Production settings in the same draft. */
export const ProductionFields = StudioForm.withFieldGroup({
	defaultValues: defaultProduction,
	props: defaultProps,
	render: ({
		group,
		line,
		initialOutcomesOpen,
		isDefault,
		onLineChangeFn,
		onDefaultChangeFn,
	}) => (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="ProductionFields"
		>
			<LineFields
				value={line}
				label={null}
				name="production"
				initialOutcomesOpen={initialOutcomesOpen}
				onChangeFn={onLineChangeFn}
			/>
			<StudioFormCard>
				<StudioFormSectionDivider title="Production Line" />
				<div className="grid gap-4">
					<group.AppField name="artwork">
						{(field) => (
							<ResourceReferenceControl
								label="Artwork"
								clearLabel="Clear"
								emptyLabel="No artwork matches this search."
								resourceType="artwork"
								optional
								value={field.state.value ?? ""}
								error={readStudioFieldErrorFn(field.state.meta.errors)}
								onBlurFn={field.handleBlur}
								onChangeFn={(value) => field.handleChange(value || undefined)}
							/>
						)}
					</group.AppField>
				</div>
				<div className="grid grid-cols-2 items-start gap-4">
					<div className="grid min-w-0 gap-2">
						<group.AppField name="runtimeMs">
							{(field) => (
								<field.DurationField
									label="Duration (mm:ss)"
									step={100}
									description="Fixed work time captured when the job starts. Run while independently controls pause and resume."
								/>
							)}
						</group.AppField>
					</div>
					<group.AppField name="ui">
						{(field) => (
							<field.ChoiceField
								label="Interface"
								options={[
									{
										value: "default",
										label: "Default",
										icon: List,
										description: "Show the Line's inputs.",
									},
									{
										value: "simple",
										label: "Simple",
										icon: EyeOff,
										description:
											"Hide inputs while keeping work controls and requirements.",
									},
								]}
								description={
									<Markdown>
										{
											"**Default** shows the Line's inputs. **Simple** keeps the work controls visible and hides the inputs. The requirements still apply."
										}
									</Markdown>
								}
							/>
						)}
					</group.AppField>
				</div>
				<StudioChoiceControl
					label="Default"
					description="Select the authored Default for this Item. Players can override it on a live Item."
					value={isDefault ? "yes" : "no"}
					onChangeFn={(choice) => onDefaultChangeFn(choice === "yes")}
					options={[
						{
							value: "yes",
							label: "Yes",
							icon: Star,
							description: "Use this as the Item's authored Default Line.",
						},
						{
							value: "no",
							label: "No",
							icon: StarOff,
							description: "Leave this Line outside the authored Default selection.",
						},
					]}
				/>
			</StudioFormCard>
			<StudioFormCard>
				<group.AppField name="available">
					{(field) => (
						<ConditionControl
							label="Available"
							optional
							value={field.state.value}
							error={readStudioFieldErrorFn(field.state.meta.errors)}
							onBlurFn={field.handleBlur}
							onChangeFn={field.handleChange}
							description="Required to start this recipe."
						/>
					)}
				</group.AppField>
				<group.AppField name="runWhile">
					{(field) => (
						<ConditionControl
							label="Run while"
							optional
							value={field.state.value}
							error={readStudioFieldErrorFn(field.state.meta.errors)}
							onBlurFn={field.handleBlur}
							onChangeFn={field.handleChange}
							description="Required to start and continue work. Work pauses while this condition is false."
						/>
					)}
				</group.AppField>
				<group.AppField name="visible">
					{(field) => (
						<ConditionControl
							label="Visible"
							optional
							value={field.state.value}
							error={readStudioFieldErrorFn(field.state.meta.errors)}
							onBlurFn={field.handleBlur}
							onChangeFn={field.handleChange}
							description="Show this Line when the selected Condition passes. Without a Condition it is always visible. Visibility never pauses work."
						/>
					)}
				</group.AppField>
			</StudioFormCard>
		</div>
	),
});
