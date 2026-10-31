import { Markdown } from "~/ui/ui/Markdown";
import { createId } from "@paralleldrive/cuid2";
import { useStore } from "@tanstack/react-form";
import { match, P } from "ts-pattern";
import { createLineFn } from "~/production-authoring/fn/createLineFn";
import { duplicateLineFn } from "~/production-authoring/fn/duplicateLineFn";
import { setLineMarkerFn } from "~/production-authoring/fn/setLineMarkerFn";
import { ProductionLineOption } from "~/production-authoring/ui/ProductionLineOption";
import { LineFields } from "~/production-authoring/ui/LineFields";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";

import { readLineSectionFn } from "~/item-authoring/fn/readLineSectionFn";

const LineSections = {
	manual: {
		section: "production",
		trigger: "manual",
		dataUi: "StudioProductionLinesCollection",
	},
	interval: {
		section: "interval",
		trigger: "clock-interval",
		dataUi: "StudioIntervalLinesCollection",
	},
	lifetime: {
		section: "lifetime",
		trigger: "item-termination",
		terminationCause: "expired",
		dataUi: "StudioLifetimeLinesCollection",
	},
	units: {
		section: "units",
		trigger: "item-termination",
		terminationCause: "depleted",
		dataUi: "StudioUnitLinesCollection",
	},
} as const;

/** One canonical line collection, projected into manual or automatic authoring. */
export const ProductionLinesSection = ({
	kind,
}: {
	readonly kind: "manual" | "lifetime" | "interval" | "units";
}) => {
	const { form, project, productionLineUid } = useFormSession();

	const allLines = useStore(form.store, (state) => state.values.lines) ?? [];
	const invalidLineFocus = useFormValidationFocus(allLines);
	const section = LineSections[kind];
	const indices = allLines.flatMap((line, index) =>
		readLineSectionFn(line) === section.section
			? [
					index,
				]
			: [],
	);
	const lines = indices.map((index) => allLines[index]);
	const title = {
		manual: "Production lines",
		interval: "Interval lines",
		lifetime: "Lifetime lines",
		units: "Unit lines",
	}[kind];
	const description = {
		manual: (
			<Markdown>
				{
					"Each line is a job this Item can perform, with its own duration, ingredients, Conditions and results. Add a line for each recipe you want to offer.\n\nAdding the first line turns on Production. Removing all lines turns Production off."
				}
			</Markdown>
		),
		interval: (
			<Markdown>
				Each time the Interval timer fires, one available job from this list is chosen.
				Higher Weight makes a job more likely. Use the plus button to add one.
			</Markdown>
		),
		lifetime: (
			<Markdown>
				Choose what happens when this Item's Lifetime runs out. One available job is chosen;
				higher Weight makes it more likely. Use the plus button to add a job.
			</Markdown>
		),
		units: (
			<Markdown>
				Choose what happens when this Item runs out of Units. One available job is chosen;
				higher Weight makes it more likely. Use the plus button to add a job.
			</Markdown>
		),
	}[kind];
	const addLineFn = () => {
		const currentLines = form.state.values.lines ?? [];
		const line = createLineFn(currentLines, "", "", createId(), project.config);
		form.setFieldValue("lines", [
			...currentLines,
			{
				...line,
				trigger: section.trigger,
				runtimeMs: match(kind)
					.with(P.union("interval", "lifetime"), () => 0)
					.otherwise(() => line.runtimeMs),
				...match(section)
					.with(
						{
							terminationCause: P.select(),
						},
						(terminationCause) => ({
							terminationCause,
						}),
					)
					.otherwise(() => ({})),
				default:
					section.trigger === "manual" &&
					!currentLines.some((existing) => existing.default),
			},
		]);
	};
	return (
		<StudioFormSection
			description={description}
			title={title}
		>
			<form.AppField
				name="lines"
				mode="array"
			>
				{(linesField) => (
					<StudioCollectionSelector
						dataUi={section.dataUi}
						count={lines.length}
						itemLabelFn={(index) =>
							lines[index].title || `Production line ${index + 1}`
						}
						itemSearchTermsFn={(index) => [
							lines[index].uid,
							lines[index].description ?? "",
						]}
						itemRelatedSearchTermsFn={(index) =>
							readCapabilityRelatedTermsFn(lines[index], project.config)
						}
						renderItemContentFn={(index, label) => (
							<ProductionLineOption
								items={project.config.itemById}
								line={lines[index]}
								label={label}
							/>
						)}
						initialSelectedIndex={Math.max(
							0,
							lines.findIndex((line) => line.uid === productionLineUid),
						)}
						focusRequest={
							invalidLineFocus === undefined ||
							!indices.includes(invalidLineFocus.index)
								? undefined
								: {
										...invalidLineFocus,
										index: indices.indexOf(invalidLineFocus.index),
									}
						}
						label={title}
						navigationCard
						onAddFn={addLineFn}
						onDuplicateFn={(index) => {
							const currentLines = form.state.values.lines ?? [];
							const absoluteIndex = indices[index];
							const duplicate = duplicateLineFn(
								currentLines[absoluteIndex],
								createId(),
							);
							form.setFieldValue("lines", [
								...currentLines.slice(0, absoluteIndex + 1),
								duplicate,
								...currentLines.slice(absoluteIndex + 1),
							]);
						}}
						onRemoveFn={(index) => linesField.removeValue(indices[index])}
					>
						{(index) => (
							<LineFields
								form={form}
								fields={`lines[${indices[index]}]`}
								label={null}
								onMarkerChangeFn={(value) =>
									form.setFieldValue(
										"lines",
										setLineMarkerFn(
											form.state.values.lines ?? [],
											indices[index],
											value,
										),
									)
								}
							/>
						)}
					</StudioCollectionSelector>
				)}
			</form.AppField>
		</StudioFormSection>
	);
};
