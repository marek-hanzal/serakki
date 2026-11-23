import { useStudioUidCreation } from "~studio/authoring-session/ui/useStudioUidCreation";
import { useContext } from "react";
import { Factory } from "lucide-react";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { useFormValidation } from "~studio/item-authoring/ui/useFormValidation";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { ProductionFields } from "~studio/production-authoring/ui/ProductionFields";
import { LineAuthoringContext } from "~studio/production-authoring/ui/LineAuthoringContext";
import { ProductionLineOption } from "~studio/production-authoring/ui/ProductionLineOption";
import { editStudioCollectionFn } from "~studio/studio-control/fn/editStudioCollectionFn";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";

/** Each Production Line owns its recipe and immutable identity; only the selected Line keeps the form selection. */
export const ProductionBindingsControl = () => {
	const { value: ownerItem, updateFn, selection } = useFormSession();
	const { productionUid } = selection;
	const creation = useStudioUidCreation();
	const panels = useContext(StudioFormPanelsContext);
	const productions = ownerItem.production?.lines ?? [];
	const { issues, focusRequest } = useFormValidation([
		"production",
		"lines",
	]);
	const editLinesFn = (edit: editStudioCollectionFn.Edit<ProductionDraft.Production>) =>
		updateLinesFn((lines) => editStudioCollectionFn(lines, edit));
	const updateLinesFn = (
		update: (lines: ProductionDraft.Production[]) => ProductionDraft.Production[],
	) =>
		updateFn((current) =>
			current.production === undefined
				? current
				: {
						...current,
						production: {
							...current.production,
							lines: update(current.production.lines),
						},
					},
		);
	return (
		<StudioCollectionSelector
			dataUi="StudioProductionBindingsCollection"
			label="Production Lines"
			panel={
				panels === undefined
					? undefined
					: {
							initialOpen: productionUid !== undefined,
							title: "Production",
							openLabel: "View Production Lines",
							openAction: "open production list",
							entryTitle: "Production Line",
							createLabel: "Create Production recipe",
							icon: Factory,
						}
			}
			count={productions.length}
			error={creation.error ?? issues.find(({ path }) => path.length === 0)?.message}
			focusRequest={focusRequest}
			initialSelectedIndex={Math.max(
				0,
				productions.findIndex(({ uid }) => uid === productionUid),
			)}
			itemLabelFn={(index) => productions[index].title || `Production Line ${index + 1}`}
			itemSearchTermsFn={(index) => [
				productions[index].uid,
			]}
			renderItemContentFn={(index, label) => (
				<ProductionLineOption
					ownerItem={ownerItem}
					line={productions[index]}
					label={label}
				/>
			)}
			onAddFn={() =>
				creation.createFn((uid) =>
					editLinesFn({
						type: "append",
						value: {
							uid,
							title: "",
							description: "",
							input: [],
							outcome: {
								type: "sequence",
								outcome: [],
							},
							runtimeMs: 0,
							ui: "default",
						},
					}),
				)
			}
			onDuplicateFn={(index) =>
				creation.createFn((uid) =>
					editLinesFn({
						type: "duplicate",
						index,
						copyFn: (line) => ({
							...structuredClone(line),
							uid,
						}),
					}),
				)
			}
			onMoveFn={(from, to) =>
				editLinesFn({
					type: "move",
					from,
					to,
				})
			}
			onRemoveFn={(index) =>
				editLinesFn({
					type: "remove",
					index,
				})
			}
		>
			{(index) => {
				const line = productions[index];
				return (
					<LineAuthoringContext
						value={{
							selection: productionUid === line.uid ? selection : {},
						}}
					>
						<ProductionFields
							path={[
								"production",
								"lines",
								index,
							]}
							line={line}
							onChangeFn={(change) =>
								updateLinesFn((lines) =>
									lines.map((entry) =>
										entry.uid === line.uid
											? {
													...entry,
													...change,
												}
											: entry,
									),
								)
							}
						/>
					</LineAuthoringContext>
				);
			}}
		</StudioCollectionSelector>
	);
};
