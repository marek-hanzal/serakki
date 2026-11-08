import { Gauge } from "lucide-react";
import { useContext, type ReactNode } from "react";
import { match, P } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { readSelfCounterChoicesFn } from "~/counter/fn/readSelfCounterChoicesFn";
import { CounterDefinitionDetail } from "~/counter/ui/CounterDefinitionDetail";
import { CounterOwnerEditLink } from "~/item-authoring/ui/CounterOwnerEditLink";
import { LineAuthoringContext } from "~/production-authoring/ui/LineAuthoringContext";
import { StudioClearButton } from "~/studio-control/ui/StudioClearButton";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";

/** Binds the Counter UID in the caller's already resolved authoring namespace. */
export const CounterPicker = ({
	value,
	itemUid,
	commonCounters,
	description,
	emptyLabel,
	error,
	onChangeFn,
}: {
	readonly value: string;
	readonly itemUid?: string;
	readonly commonCounters?: readonly readSelfCounterChoicesFn.Choice[];
	readonly description: ReactNode;
	readonly emptyLabel: string;
	readonly error?: string;
	readonly onChangeFn: (uid: string) => void;
}) => {
	const { config } = useStudioProject();
	const authoring = useContext(LineAuthoringContext);
	const panels = useContext(StudioFormPanelsContext);
	const item = itemUid === undefined ? undefined : config.itemById.get(itemUid);
	const counters = item?.counters ?? [];
	const renderLocalFn =
		itemUid !== undefined && authoring?.selfItem?.uid === itemUid
			? authoring.renderCounterPickerFn
			: undefined;
	const selected = counters.findIndex(({ uid }) => uid === value);
	return (
		<StudioValueField
			as="fieldset"
			label="Counter"
			description={description}
			error={error}
			required
		>
			<div className="flex min-w-0 items-center gap-3">
				<div className="min-w-0 flex-1">
					{match({
						renderLocalFn,
						item,
						panels,
						commonCounters,
					})
						.with(
							{
								renderLocalFn: P.nonNullable,
							},
							({ renderLocalFn }) => renderLocalFn(value, onChangeFn),
						)
						.with(
							{
								item: P.nonNullable,
								panels: P.nonNullable,
							},
							({ item }) => (
								<StudioCollectionSelector
									key={item.uid}
									dataUi="StudioReferencedCounters"
									label="Counters"
									panel={{
										title: "Counters",
										entryTitle: "Counter",
										openLabel: counters[selected]?.title || "Choose a Counter",
										openAction: "open counter selection",
										icon: Gauge,
									}}
									count={counters.length}
									initialSelectedIndex={Math.max(0, selected)}
									itemLabelFn={(index) => counters[index].title}
									itemSearchTermsFn={(index) => [
										counters[index].uid,
									]}
									onEntrySelectFn={(index) => onChangeFn(counters[index].uid)}
								>
									{(index) => (
										<div className="grid gap-4">
											<CounterDefinitionDetail counter={counters[index]} />
											<CounterOwnerEditLink
												itemUid={item.uid}
												counterUid={counters[index].uid}
											/>
										</div>
									)}
								</StudioCollectionSelector>
							),
						)
						.with(
							{
								commonCounters: P.nonNullable,
							},
							({ commonCounters }) =>
								commonCounters.length === 0 ? (
									<span className="text-sm text-muted">{emptyLabel}</span>
								) : (
									<StudioSearchCombobox
										label="Counter"
										labelVisible={false}
										placeholder="Choose a Counter"
										emptyLabel={emptyLabel}
										displaySelectedLabel
										options={commonCounters.map(({ uid, title }) => ({
											id: uid,
											label: title || "Unnamed Counter",
											meta: "Local Counter shared by every explicitly bound Self Item.",
											terms: [
												uid,
											],
										}))}
										value={value}
										renderPreviewFn={() => (
											<Gauge className="size-5 text-accent" />
										)}
										onChangeFn={onChangeFn}
									/>
								),
						)
						.otherwise(() => (
							<span className="text-sm text-muted">{emptyLabel}</span>
						))}
				</div>
				{value === "" ? null : (
					<StudioClearButton
						data-action="clear counter"
						onClick={() => onChangeFn("")}
					/>
				)}
			</div>
			{renderLocalFn === undefined && item !== undefined && counters.length === 0 ? (
				<CounterOwnerEditLink itemUid={item.uid} />
			) : null}
		</StudioValueField>
	);
};
