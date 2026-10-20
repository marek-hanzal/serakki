import { createId } from "@paralleldrive/cuid2";
import { useStore } from "@tanstack/react-form";
import { createLineFn } from "~/production-authoring/fn/createLineFn";
import { duplicateLineFn } from "~/production-authoring/fn/duplicateLineFn";
import { setLineMarkerFn } from "~/production-authoring/fn/setLineMarkerFn";
import { ProductionLineOption } from "~/production-authoring/ui/ProductionLineOption";
import { LineFields } from "~/production-authoring/ui/LineFields";
import { EditorCollectionSelector } from "~/editor-control/ui/EditorCollectionSelector";
import { EditorFormSection } from "~/editor-control/ui/EditorFormSection";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { Mx } from "~/translation/ui/Mx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { readLineSectionFn } from "~/item-authoring/fn/readLineSectionFn";

const LineSections = {
	manual: {
		section: "production",
		trigger: "manual",
		dataUi: "EditorProductionLinesCollection",
	},
	interval: {
		section: "interval",
		trigger: "clock-interval",
		dataUi: "EditorIntervalLinesCollection",
	},
	lifetime: {
		section: "lifetime",
		trigger: "item-termination",
		terminationCause: "expired",
		dataUi: "EditorLifetimeLinesCollection",
	},
	units: {
		section: "units",
		trigger: "item-termination",
		terminationCause: "depleted",
		dataUi: "EditorUnitLinesCollection",
	},
} as const;

/** One canonical line collection, projected into manual or automatic authoring. */
export const ProductionLinesSection = ({
	kind,
}: {
	readonly kind: "manual" | "lifetime" | "interval" | "units";
}) => {
	const { form, project, productionLineUid } = useFormSession();
	const translator = useTranslator();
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
		manual: translator.textFn("Product lines"),
		interval: translator.textFn("Interval lines"),
		lifetime: translator.textFn("Lifetime lines"),
		units: translator.textFn("Unit lines"),
	}[kind];
	const description = {
		manual: <Mx label="Product lines help" />,
		interval: <Mx label="Interval lines help" />,
		lifetime: <Mx label="Lifetime lines help" />,
		units: <Mx label="Unit lines help" />,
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
		<EditorFormSection
			description={description}
			title={title}
		>
			<form.AppField
				name="lines"
				mode="array"
			>
				{(linesField) => (
					<EditorCollectionSelector
						dataUi={section.dataUi}
						count={lines.length}
						itemLabelFn={(index) =>
							lines[index].title ||
							`${translator.textFn("Production line")} ${index + 1}`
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
					</EditorCollectionSelector>
				)}
			</form.AppField>
		</EditorFormSection>
	);
};
