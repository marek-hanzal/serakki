import { Markdown } from "~/ui/ui/Markdown";

import type { InputSchema as LineInputSchema } from "~/production-input/schema/InputSchema";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import type { UnitsSchema } from "~/production-input/schema/UnitsSchema";
import { match, P } from "ts-pattern";
import { QueryDistanceControl } from "~/production-authoring/ui/QueryDistanceControl";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { SectionEnd } from "~/ui/ui/SectionEnd";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";

const hasUnitsFn = (item: ItemSchema.Type) => item.units !== undefined;

const UnitsSelfUnitCostControl = ({
	error,
	input,
	onChangeFn,
}: {
	readonly error?: string;
	readonly input: UnitsSchema.Type;
	readonly onChangeFn: (input: UnitsSchema.Type) => void;
}) => {
	const units = input.units;
	return (
		<div
			className="grid gap-3"
			data-ui="StudioInputUnitCost"
		>
			<StudioNumberControl
				description={
					<Markdown>
						{
							"Units spent from this item when the action or production starts.\n\nThe item stays in place until its Units run out. Then it ends and may run one of the ending jobs you added in Units.\n"
						}
					</Markdown>
				}
				error={error}
				label="Unit cost"
				value={units.cost}
				min={1}
				onChangeFn={(cost) =>
					onChangeFn({
						...input,
						units: {
							...units,
							cost,
						},
					})
				}
			/>
		</div>
	);
};

const MaterialInputControl = ({
	input,
	issues,
	onChangeFn,
}: {
	readonly input: MaterialSchema.Type;
	readonly issues: ReadonlyArray<StudioFormValidationIssue>;
	readonly onChangeFn: (input: MaterialSchema.Type) => void;
}) => {
	return (
		<div className="grid gap-3">
			<SelectorControl
				description={
					<Markdown>
						{
							"The item delivered into this input.\n\nProduction waits for **Minimum**, then takes up to **Maximum**. **Consume** removes them when production finishes; **Reserve** returns them afterward.\n"
						}
					</Markdown>
				}
				error={readStudioFormValidationErrorFn(issues, "query", "selector")}
				label="Required item"
				value={input.query.selector}
				onChangeFn={(selector) =>
					onChangeFn({
						...input,
						query: {
							...input.query,
							selector,
						},
					})
				}
			/>
			<div className="grid grid-cols-2 items-start gap-3">
				<div className="grid min-w-0 grid-cols-2 gap-3">
					<StudioNumberControl
						error={readStudioFormValidationErrorFn(issues, "quantity", "min")}
						description={
							<Markdown>
								{
									"Fewest matching items needed before the line may start.\n\nSet **0** to allow a run without this material. The run may take up to **Maximum**, or all available matches when Maximum is empty.\n"
								}
							</Markdown>
						}
						label="Minimum"
						min={0}
						value={input.quantity.min}
						onChangeFn={(min) =>
							onChangeFn({
								...input,
								quantity: {
									...input.quantity,
									min,
									max:
										input.quantity.max !== undefined && min > input.quantity.max
											? min
											: input.quantity.max,
								},
							})
						}
					/>
					<StudioNumberControl
						error={readStudioFormValidationErrorFn(issues, "quantity", "max")}
						description={
							<Markdown>
								{
									"Most items one run may consume or reserve.\n\nLeave empty to collect every available matching item. Material is selected once for each run; items appearing during delivery wait for the next run.\n"
								}
							</Markdown>
						}
						label="Maximum"
						required={false}
						min={0}
						value={input.quantity.max ?? Number.NaN}
						onChangeFn={(max) =>
							onChangeFn({
								...input,
								quantity: {
									min: Number.isNaN(max)
										? input.quantity.min
										: Math.min(input.quantity.min, max),
									max: Number.isNaN(max) ? undefined : max,
								},
							})
						}
					/>
				</div>
				<div className="flex min-w-0 justify-end">
					<QueryDistanceControl
						error={readStudioFormValidationErrorFn(issues, "query", "distance")}
						value={input.query}
						onChangeFn={(query) =>
							onChangeFn({
								...input,
								query,
							})
						}
					/>
				</div>
			</div>
		</div>
	);
};

const UnitsTargetUnitCostControl = ({
	input,
	issues,
	onChangeFn,
}: {
	readonly input: UnitsSchema.Type;
	readonly issues: ReadonlyArray<StudioFormValidationIssue>;
	readonly onChangeFn: (input: UnitsSchema.Type) => void;
}) => {
	const project = useStudioProject();

	const units = input.units;
	const selectedItem = project.config.itemById.get(input.query.selector.itemUid);
	const selectedItemUnitAmount = selectedItem?.units?.amount;
	const targetMissingUnits = selectedItem !== undefined && selectedItem.units === undefined;
	const selectedItemError = readStudioFormValidationErrorFn(issues, "query", "selector");
	return (
		<div
			className="grid gap-3"
			data-ui="StudioInputUnitCost"
		>
			<SelectorControl
				description={
					<Markdown>
						{
							"Choose a Board item that pays the Unit cost.\n\n- **Selected item:** which kind may pay.\n- **Board distance:** how far away Serakki may look.\n- **Cost:** Units removed each time the action or job starts.\n\nThe payer stays in place. At zero Units, it ends and can run a job from its Units tab.\n"
						}
					</Markdown>
				}
				emptyLabel="No item with Units enabled matches this search."
				error={match({
					targetMissingUnits,
					itemUid: input.query.selector.itemUid,
					selectedItemError,
				})
					.with(
						{
							targetMissingUnits: true,
						},
						() => "Selected target must have Units enabled.",
					)
					.with(
						{
							itemUid: "",
							selectedItemError: P.string,
						},
						() => "Select an item with Units enabled.",
					)
					.otherwise(() => selectedItemError)}
				includeItemFn={hasUnitsFn}
				label="Unit cost"
				value={input.query.selector}
				onChangeFn={(selector) => {
					const selectedUnitAmount = project.config.itemById.get(selector.itemUid)?.units
						?.amount;
					onChangeFn({
						...input,
						units: {
							...units,
							cost:
								selectedUnitAmount === undefined
									? units.cost
									: Math.min(units.cost, selectedUnitAmount),
						},
						query: {
							...input.query,
							selector,
						},
					});
				}}
			/>
			<div className="grid grid-cols-2 items-start gap-3">
				<StudioNumberControl
					disabled={selectedItemUnitAmount === undefined}
					error={readStudioFormValidationErrorFn(issues, "units", "cost")}
					label="Cost"
					value={units.cost}
					max={selectedItemUnitAmount}
					min={1}
					onChangeFn={(cost) => {
						if (selectedItemUnitAmount === undefined) return;
						onChangeFn({
							...input,
							units: {
								...units,
								cost: Math.min(cost, selectedItemUnitAmount),
							},
						});
					}}
				/>
				<div className="flex min-w-0 justify-end">
					<QueryDistanceControl
						error={readStudioFormValidationErrorFn(issues, "query", "distance")}
						value={input.query}
						onChangeFn={(query) => {
							onChangeFn({
								...input,
								units,
								query,
							});
						}}
					/>
				</div>
			</div>
		</div>
	);
};

export const InputControl = ({
	input,
	issues = [],
	onChangeFn,
	selfUnitsEnabled,
}: {
	readonly input: LineInputSchema.Type;
	readonly issues?: ReadonlyArray<StudioFormValidationIssue>;
	readonly onChangeFn: (input: LineInputSchema.Type) => void;
	readonly selfUnitsEnabled: boolean;
}) => {
	return (
		<article className="grid gap-4">
			{match(input)
				.with(
					{
						type: "materials",
					},
					(material) => (
						<MaterialInputControl
							input={material}
							issues={issues}
							onChangeFn={onChangeFn}
						/>
					),
				)
				.with(
					{
						type: "units",
					},
					(unitsInput) => {
						const units = unitsInput.units;
						return units.from === "target" ? (
							<UnitsTargetUnitCostControl
								input={unitsInput}
								issues={issues}
								onChangeFn={onChangeFn}
							/>
						) : (
							<UnitsSelfUnitCostControl
								error={
									!selfUnitsEnabled
										? "Enable Units on this item before selecting Self."
										: (readStudioFormValidationErrorFn(
												issues,
												"units",
												"from",
											) ??
											readStudioFormValidationErrorFn(
												issues,
												"units",
												"cost",
											))
								}
								input={unitsInput}
								onChangeFn={onChangeFn}
							/>
						);
					},
				)
				.exhaustive()}
			<SectionEnd />
		</article>
	);
};
