import { Box, Plus, SquareDashed, MapPin } from "lucide-react";
import { useState } from "react";
import { match, P } from "ts-pattern";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import { StudioSelectorThumbnail } from "~/authoring-form/ui/StudioSelectorThumbnail";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { BoardGridSlotClassName } from "~/board-authoring/constant/BoardGridSlotClassName";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import { readSelectorLabelFn } from "~/item-definition/fn/readSelectorLabelFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { PatternCellPositions } from "~/rule/constant/PatternCellPositions";
import type { PatternRuleSchema } from "~/rule/schema/PatternRuleSchema";
import { RuleSetHelp } from "~/ruleset/ui/RuleSetHelp";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioClearButton } from "~/studio-control/ui/StudioClearButton";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

/** Selection is presentation state; only configured neighbors belong to the Item draft. */
export const PatternRuleFields = ({
	value,
	ownerItem,
	validationIssues,
	onChangeFn,
}: {
	readonly value: PatternRuleSchema.Type;
	readonly ownerItem?: Pick<ItemSchema.Type, "uid">;
	readonly validationIssues: ReadonlyArray<StudioFormValidationIssue>;
	readonly onChangeFn: (value: PatternRuleSchema.Type) => void;
}) => {
	const project = useStudioProject();
	const { selfItem } = useLineAuthoring();
	const draftMaterialUid =
		selfItem?.uid === ownerItem?.uid ? selfItem?.artwork.materialUid : undefined;
	const originMaterialUid =
		draftMaterialUid ??
		project.config.itemById.get(ownerItem?.uid ?? "")?.artwork.materialUid ??
		"";
	const [selectedPosition, setSelectedPositionFn] = useState({
		dx: 0,
		dy: -1,
	});
	const selectedIndex = value.cells.findIndex(
		({ dx, dy }) => dx === selectedPosition.dx && dy === selectedPosition.dy,
	);
	const selectedCell = selectedIndex === -1 ? undefined : value.cells[selectedIndex];
	const selectedMode = match(selectedCell?.expect)
		.with(undefined, () => undefined)
		.with(P.union("empty", "occupied"), (expect) => expect)
		.otherwise(() => "item" as const);
	const selectedSelector = match(selectedCell?.expect)
		.with(P.union("empty", "occupied", undefined), () => undefined)
		.otherwise((selector) => selector);
	const selectedLabel =
		PatternCellPositions.find(
			({ dx, dy }) => dx === selectedPosition.dx && dy === selectedPosition.dy,
		)?.label ?? "Cell";
	const cellsError = validationIssues.find(
		({ path }) => path.length === 1 && path[0] === "cells",
	)?.message;
	const setExpectationFn = (expect: PatternRuleSchema.Type["cells"][number]["expect"]) =>
		onChangeFn({
			...value,
			cells:
				selectedCell === undefined
					? [
							...value.cells,
							{
								...selectedPosition,
								expect,
							},
						]
					: value.cells.map((cell, index) =>
							index === selectedIndex
								? {
										...cell,
										expect,
									}
								: cell,
						),
		});
	return (
		<StudioValueField
			as="div"
			dataUi="PatternRuleFields"
			label="Pattern"
			description={RuleSetHelp.pattern.content}
			error={cellsError}
			required
		>
			<div className="grid min-w-0 grid-cols-[18rem_minmax(0,1fr)] items-start gap-5">
				<div
					className="grid min-w-0 select-none grid-cols-3"
					data-ui="PatternRuleGrid"
				>
					{PatternCellPositions.map((position) => {
						const { dx, dy, label } = position;
						const key = `${dx}:${dy}`;
						const origin = dx === 0 && dy === 0;
						const cellIndex = value.cells.findIndex(
							(cell) => cell.dx === dx && cell.dy === dy,
						);
						const cell = cellIndex === -1 ? undefined : value.cells[cellIndex];
						const attributes = readDataUiFn({
							dataUi: "PatternRuleCell",
							state: {
								enabled: true,
								alternate: (dx + dy) % 2 !== 0,
								origin,
								selected: selectedPosition.dx === dx && selectedPosition.dy === dy,
								configured: cell !== undefined,
								invalid: validationIssues.some(
									({ path }) => path[0] === "cells" && path[1] === cellIndex,
								),
							},
						});
						if (origin)
							return (
								<div
									key={key}
									className={BoardGridSlotClassName}
									{...attributes}
									title={
										ownerItem === undefined
											? "Space origin"
											: "Origin — This Item"
									}
								>
									{ownerItem === undefined ? (
										<MapPin className="size-6 text-accent" />
									) : (
										<StudioItemThumbnail
											className="absolute inset-[11%] size-[78%] border-0 bg-transparent"
											materialUid={originMaterialUid}
											size="sm"
										/>
									)}
									<span className="absolute inset-x-0 bottom-0 bg-canvas/85 px-1 py-0.5 text-center text-xs font-semibold text-foreground">
										Origin
									</span>
								</div>
							);
						return (
							<button
								key={key}
								type="button"
								data-action={`select pattern cell ${label.toLowerCase()}`}
								data-dx={dx}
								data-dy={dy}
								className={`${BoardGridSlotClassName} cursor-pointer hover:shadow-[inset_0_0_0_1px_var(--ak-accent)] data-[ui-selected=true]:inset-ring-2 data-[ui-selected=true]:inset-ring-accent`}
								{...attributes}
								title={`${label} — ${match(cell?.expect)
									.with(undefined, () => "Ignored")
									.with("empty", () => "Nothing")
									.with("occupied", () => "Anything")
									.otherwise((selector) =>
										readSelectorLabelFn({
											selector,
											items: project.config.itemById,
										}),
									)}`}
								onClick={() =>
									setSelectedPositionFn({
										dx,
										dy,
									})
								}
							>
								{match(cell?.expect)
									.with(undefined, () => <Plus className="size-5 text-muted" />)
									.with("empty", () => (
										<SquareDashed className="size-8 text-accent" />
									))
									.with("occupied", () => <Box className="size-8 text-accent" />)
									.otherwise((selector) => (
										<span className="absolute inset-[11%] [&>*]:size-full [&>*]:bg-transparent">
											<StudioSelectorThumbnail
												selector={selector}
												items={project.config.itemById}
											/>
										</span>
									))}
								<span className="absolute inset-x-0 bottom-0 bg-canvas/85 px-1 py-0.5 text-center text-xs font-semibold text-foreground">
									{label}
								</span>
							</button>
						);
					})}
				</div>
				<div className="grid min-w-0 gap-3">
					<StudioFormSectionDivider
						title={selectedLabel}
						icon={MapPin}
						variant="secondary"
						action={
							<StudioClearButton
								data-action={`clear pattern cell ${selectedLabel.toLowerCase()}`}
								title="Ignore cell"
								disabled={selectedCell === undefined}
								onClick={() =>
									onChangeFn({
										...value,
										cells: value.cells.filter(
											(_, index) => index !== selectedIndex,
										),
									})
								}
							/>
						}
					/>
					<StudioChoiceControl
						label="Requirement"
						required={false}
						value={selectedMode}
						options={[
							{
								value: "item",
								label: "Item",
							},
							{
								value: "occupied",
								label: "Anything",
							},
							{
								value: "empty",
								label: "Nothing",
							},
						]}
						onChangeFn={(mode) => {
							if (mode === selectedMode) return;
							setExpectationFn(
								mode === "item"
									? {
											type: "item",
											itemUid: "",
										}
									: mode,
							);
						}}
					/>
					{selectedSelector === undefined ? null : (
						<SelectorControl
							key={`${selectedPosition.dx}:${selectedPosition.dy}`}
							label="Select"
							clearLabel="Clear"
							error={readStudioFormValidationErrorFn(
								validationIssues,
								"cells",
								selectedIndex,
								"expect",
							)}
							value={selectedSelector}
							onChangeFn={setExpectationFn}
						/>
					)}
				</div>
			</div>
		</StudioValueField>
	);
};
