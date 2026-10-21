import { useTranslator } from "~/translation/ui/useTranslator";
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
import { Mx } from "~/translation/ui/Mx";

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
	const translator = useTranslator();
	const units = input.units;
	return (
		<div
			className="grid gap-3"
			data-ui="StudioInputUnitCost"
		>
			<StudioNumberControl
				description={<Mx label="Self unit cost help" />}
				error={error}
				label={translator.textFn("Unit cost")}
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
	const translator = useTranslator();
	return (
		<div className="grid gap-3">
			<SelectorControl
				description={<Mx label="Material required item help" />}
				error={readStudioFormValidationErrorFn(issues, "query", "selector")}
				label={translator.textFn("Required item")}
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
						description={<Mx label="Material minimum quantity help" />}
						label={translator.textFn("Minimum")}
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
						description={<Mx label="Material maximum quantity help" />}
						label={translator.textFn("Maximum")}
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
	const translator = useTranslator();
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
				description={<Mx label="Target unit cost help" />}
				emptyLabel={translator.textFn("No item with Units enabled matches this search.")}
				error={match({
					targetMissingUnits,
					itemUid: input.query.selector.itemUid,
					selectedItemError,
				})
					.with(
						{
							targetMissingUnits: true,
						},
						() => translator.textFn("Selected target must have Units enabled."),
					)
					.with(
						{
							itemUid: "",
							selectedItemError: P.string,
						},
						() => translator.textFn("Select an item with Units enabled."),
					)
					.otherwise(() => selectedItemError)}
				includeItemFn={hasUnitsFn}
				label={translator.textFn("Unit cost")}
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
					label={translator.textFn("Cost")}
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
	const translator = useTranslator();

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
										? translator.textFn(
												"Enable Units on this item before selecting Self.",
											)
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
