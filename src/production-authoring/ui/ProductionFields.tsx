import { ResourceReferenceControl } from "~/authoring-form/ui/ResourceReferenceControl";
import { Star, StarOff } from "lucide-react";
import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionSchema } from "~/production/schema/ProductionSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { StudioForm } from "~/authoring-form/ui/StudioForm";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { InfluenceBindingsControl } from "~/influence/ui/InfluenceBindingsControl";
import { LineReferenceControl } from "~/production-authoring/ui/LineReferenceControl";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";

const defaultProduction: ProductionSchema.Type = {
	uid: "",
	lineUid: "",
	runtimeMs: 0,
	default: false,
	ui: "default",
	show: "",
	hide: "",
};
const defaultProps: {
	readonly lines: readonly ProductionDraft.Line[];
	readonly onDefaultChangeFn: (value: boolean) => void;
} = {
	lines: [],
	onDefaultChangeFn: () => {
		throw new Error("Production Default handler is missing.");
	},
};

/** Authors one manual use of a local Line; the definition remains in the Lines tab. */
export const ProductionFields = StudioForm.withFieldGroup({
	defaultValues: defaultProduction,
	props: defaultProps,
	render: ({ group, lines, onDefaultChangeFn }) => (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="ProductionFields"
		>
			<StudioFormCard>
				<StudioFormSectionDivider title="Production" />
				<div className="grid grid-cols-2 items-start gap-4">
					<group.AppField name="lineUid">
						{(field) => (
							<LineReferenceControl
								value={field.state.value}
								lines={lines}
								error={readStudioFieldErrorFn(field.state.meta.errors)}
								onBlurFn={field.handleBlur}
								onChangeFn={field.handleChange}
							/>
						)}
					</group.AppField>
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
							<field.SecondsField
								label="Duration (seconds)"
								step={0.1}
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
							description="Only one Production binding on this Item can be Default."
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
				<StudioFormSectionDivider
					title="Visibility"
					description={
						<Markdown>
							{
								"**Show** must pass and **Hide** must fail for this Production to be visible. The Line's Enable and Disable Conditions independently control whether it can run."
							}
						</Markdown>
					}
				/>
				<div className="grid grid-cols-2 items-start gap-4">
					<group.AppField name="show">
						{(field) => (
							<ConditionControl
								label="Show"
								value={field.state.value}
								error={readStudioFieldErrorFn(field.state.meta.errors)}
								onBlurFn={field.handleBlur}
								onChangeFn={field.handleChange}
							/>
						)}
					</group.AppField>
					<group.AppField name="hide">
						{(field) => (
							<ConditionControl
								label="Hide"
								value={field.state.value}
								error={readStudioFieldErrorFn(field.state.meta.errors)}
								onBlurFn={field.handleBlur}
								onChangeFn={field.handleChange}
							/>
						)}
					</group.AppField>
				</div>
			</StudioFormCard>
			<StudioFormCard>
				<StudioFormSectionDivider
					title="Influences"
					description={
						<Markdown>
							{
								"Use **+** to assign a shared Influence. Active multipliers combine first, followed by fixed time changes. The result is captured when a job starts. Removing an assignment keeps its shared definition.\n\nCreate and edit definitions in this Item’s **Influences** section."
							}
						</Markdown>
					}
				/>
				<group.AppField name="influences">
					{(field) => (
						<InfluenceBindingsControl
							consumer={{
								type: "duration",
							}}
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
