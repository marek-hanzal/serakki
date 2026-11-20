// long-file: 302 lines; one Pattern editor: the neighbor grid and the requirement picker share the selected cell and its expectation.
import type { z } from "zod";
import { Asterisk, Box, Eraser, MapPin, Plus, SquareDashed } from "lucide-react";
import { useState } from "react";
import { match, P } from "ts-pattern";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { StudioSelectorThumbnail } from "~studio/authoring-form/ui/StudioSelectorThumbnail";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { BoardGridSlotClassName } from "~studio/board-authoring/constant/BoardGridSlotClassName";
import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";
import { readSelectorLabelFn } from "~studio/item-definition/fn/readSelectorLabelFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { SelectorControl } from "~studio/production-authoring/ui/SelectorControl";
import { PatternCellPositions } from "~studio/rule/constant/PatternCellPositions";
import type { PatternRuleSchema } from "~/rule/schema/PatternRuleSchema";
import { PatternRuleHelp } from "~studio/rule/ui/PatternRuleHelp";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { Button } from "~/primitive/ui/Button";

const cellRequirements = [
	{
		value: "item",
		label: "Item",
		icon: Box,
	},
	{
		value: "any",
		label: "Anything",
		icon: Asterisk,
	},
	{
		value: "empty",
		label: "Nothing",
		icon: SquareDashed,
	},
	{
		value: "ignore",
		label: "Ignore cell",
		icon: Eraser,
	},
] as const;

/** Selection is presentation state; only configured neighbors belong to the Item draft. */
export const PatternRuleFields = ({
	value,
	ownerItem,
	validationIssues,
	onChangeFn,
}: {
	readonly value: z.infer<typeof PatternRuleSchema>;
	readonly ownerItem?: Pick<ItemSchema.Type, "uid">;
	readonly validationIssues: ReadonlyArray<StudioFormValidationIssue>;
	readonly onChangeFn: (value: z.infer<typeof PatternRuleSchema>) => void;
}) => {
	const project = useStudioProject();
	const { selfItem } = useLineAuthoring();
	const draftMaterialUid =
		selfItem?.uid === ownerItem?.uid ? selfItem?.artwork.materialUid : undefined;
	const originMaterialUid =
		draftMaterialUid ??
		project.config.itemById.get(ownerItem?.uid ?? 0)?.artwork.materialUid ??
		0;
	const [selectedPosition, setSelectedPositionFn] = useState({
		dx: 0,
		dy: -1,
	});
	const selectedIndex = value.cells.findIndex(
		({ dx, dy }) => dx === selectedPosition.dx && dy === selectedPosition.dy,
	);
	const selectedCell = selectedIndex === -1 ? undefined : value.cells[selectedIndex];
	const selectedMode = match(selectedCell?.expect)
		.with(undefined, () => "ignore" as const)
		.with("empty", (expect) => expect)
		.with(
			{
				type: "any",
			},
			() => "any" as const,
		)
		.otherwise(() => "item" as const);
	const selectedSelector = match(selectedCell?.expect)
		.with(
			P.union("empty", undefined, {
				type: "any",
			}),
			() => undefined,
		)
		.otherwise((selector) => selector);
	const cellsError = validationIssues.find(
		({ path }) => path.length === 1 && path[0] === "cells",
	)?.message;
	const setExpectationFn = (
		expect: z.infer<typeof PatternRuleSchema>["cells"][number]["expect"],
	) =>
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
			description={PatternRuleHelp}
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
									.with(
										{
											type: "any",
										},
										() => "Anything",
									)
									.otherwise((selector) =>
										readSelectorLabelFn({
											groups: project.config.groups,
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
									.with(
										{
											type: "any",
										},
										() => <Asterisk className="size-8 text-accent" />,
									)
									.otherwise((selector) => (
										<span className="absolute inset-[11%] [&>*]:size-full [&>*]:bg-transparent">
											<StudioSelectorThumbnail
												selector={selector}
												items={project.config.itemById}
											/>
										</span>
									))}
							</button>
						);
					})}
				</div>
				<div className="grid min-w-0 gap-3">
					<div className="grid gap-2">
						{cellRequirements.map(({ value: mode, label, icon: Icon }) => (
							<Button
								key={mode}
								data-action={`select pattern requirement ${label.toLowerCase()}`}
								{...readDataUiFn({
									dataUi: "PatternRuleRequirement",
									state: {
										selected: mode === selectedMode,
									},
								})}
								className="w-full justify-start gap-3 border-line bg-surface px-3 text-left font-normal shadow-none data-[ui-selected=true]:border-accent data-[ui-selected=true]:bg-selection"
								onClick={() => {
									if (mode === selectedMode) return;
									if (mode === "ignore") {
										onChangeFn({
											...value,
											cells: value.cells.filter(
												(_, index) => index !== selectedIndex,
											),
										});
										return;
									}
									setExpectationFn(
										match(mode)
											.with(
												"item",
												() =>
													({
														type: "item",
														itemUid: 0,
													}) as const,
											)
											.with(
												"any",
												() =>
													({
														type: "any",
													}) as const,
											)
											.with("empty", () => "empty" as const)
											.exhaustive(),
									);
								}}
							>
								<Icon className="size-4 shrink-0" />
								{label}
							</Button>
						))}
					</div>
					{selectedSelector === undefined ? null : (
						<SelectorControl
							key={`${selectedPosition.dx}:${selectedPosition.dy}`}
							allowAny={false}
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
