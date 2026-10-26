import { Markdown } from "~/ui/ui/Markdown";
import { createId } from "@paralleldrive/cuid2";
import { useStore } from "@tanstack/react-form";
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
					"Each line is one job this item can perform, with its own time, requirements, rules and output. Its UID is assigned automatically and stays the same when you rename or reorder it. Duplicating a line or copying Production creates fresh UIDs.\n\nThe first line enables Production and removes Action. Removing every line disables Production.\n"
				}
			</Markdown>
		),
		interval: (
			<Markdown>
				Lines selected by weight on each eligible Interval pulse. The plus button creates an
				Interval line directly.
			</Markdown>
		),
		lifetime: (
			<Markdown>
				Lines selected by weight when this item's Lifetime expires. The plus button creates
				a Lifetime line directly.
			</Markdown>
		),
		units: (
			<Markdown>
				Lines selected by weight when this item's Units run out. The plus button creates a
				Unit line directly.
			</Markdown>
		),
	}[kind];
	const addLineFn = () => {
		const currentLines = form.state.values.lines ?? [];
		const line = createLineFn(currentLines, "", "", createId());
		form.setFieldValue("lines", [
			...currentLines,
			{
				...line,
				trigger: section.trigger,
				runtimeMs: kind === "interval" || kind === "lifetime" ? 0 : line.runtimeMs,
				...("terminationCause" in section
					? {
							terminationCause: section.terminationCause,
						}
					: {}),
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
							readCapabilityRelatedTermsFn(lines[index], project.config.itemById)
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
