import { ResourceReferenceControl } from "~/authoring-form/ui/ResourceReferenceControl";
import { Star, StarOff } from "lucide-react";
import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { StudioForm } from "~/authoring-form/ui/StudioForm";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { InfluenceCollectionControl } from "~/influence/ui/InfluenceCollectionControl";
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
	default: false,
	ui: "default",
	available: undefined,
	visible: undefined,
};
const defaultProps: {
	readonly line: ProductionDraft.Line;
	readonly onLineChangeFn: (change: LineFields.Change) => void;
	readonly onDefaultChangeFn: (value: boolean) => void;
} = {
	line: defaultProduction,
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
	render: ({ group, line, onLineChangeFn, onDefaultChangeFn }) => (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="ProductionFields"
		>
			<LineFields
				value={line}
				label={null}
				name="production"
				onChangeFn={onLineChangeFn}
			/>
			<StudioFormCard>
				<StudioFormSectionDivider title="Production" />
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
					<group.AppField name="runtimeMs">
						{(field) => (
							<field.DurationField
								label="Duration (mm:ss)"
								step={100}
								description={
									<Markdown>
										{
											"The base time for one job before active Influences apply. The resulting time is captured when the job starts."
										}
									</Markdown>
								}
							/>
						)}
					</group.AppField>
					<group.AppField name="ui">
						{(field) => (
							<field.ChoiceField
								label="Interface"
								options={[
									{
										value: "default",
										label: "Default",
									},
									{
										value: "simple",
										label: "Simple",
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
				<group.Subscribe selector={(state) => state.values.default}>
					{(isDefault) => (
						<StudioChoiceControl
							label="Default"
							description="Only one Production Line on this Item can be Default."
							value={isDefault ? "yes" : "no"}
							onChangeFn={(choice) => onDefaultChangeFn(choice === "yes")}
							options={[
								{
									value: "yes",
									label: "Yes",
									icon: Star,
									description: "Use this as the Item's main Production.",
								},
								{
									value: "no",
									label: "No",
									icon: StarOff,
									description:
										"Keep this Production available without making it the default.",
								},
							]}
						/>
					)}
				</group.Subscribe>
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
							description="Admit and continue this Production only when the selected Condition passes. Without a Condition it is always available."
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
							description="Show this Production only when the selected Condition passes. Without a Condition it is always visible. Available independently controls whether it can run."
						/>
					)}
				</group.AppField>
			</StudioFormCard>
			<StudioFormCard>
				<StudioFormSectionDivider
					title="Influences"
					description={
						<Markdown>
							{
								"Open **View influences**, then **Create influence** to add a duration change to this Production. Its Condition comes from this Item. Active multipliers combine first, followed by fixed time changes. The result is captured when a job starts."
							}
						</Markdown>
					}
				/>
				<group.AppField name="influences">
					{(field) => (
						<InfluenceCollectionControl
							consumer="duration"
							value={field.state.value}
							error={readStudioFieldErrorFn(field.state.meta.errors)}
							onChangeFn={field.handleChange}
						/>
					)}
				</group.AppField>
			</StudioFormCard>
		</div>
	),
});
