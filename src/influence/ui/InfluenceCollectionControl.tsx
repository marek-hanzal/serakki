import { Clock3, Plus, Sparkles, X } from "lucide-react";
import { useContext } from "react";
import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { readInfluenceChangeLabelFn } from "~/influence/fn/readInfluenceChangeLabelFn";
import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import { InfluenceFields } from "~/influence/ui/InfluenceFields";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioCollectionOption } from "~/studio-control/ui/StudioCollectionOption";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";
import { StudioPanelOpenButton } from "~/studio-control/ui/StudioPanelOpenButton";

interface InfluenceCollectionControlProps {
	readonly ownerUid: string;
	readonly target: readInfluenceChangeLabelFn.Target;
	readonly value?: readonly InfluenceSchema.Type[];
	readonly onChangeFn?: (value: InfluenceSchema.Type[] | undefined) => void;
}

/** The exact edited value owns the list, selection and modifier units. */
export const InfluenceCollectionControl = ({
	ownerUid,
	target,
	value,
	onChangeFn,
}: InfluenceCollectionControlProps) => {
	const { counterUid, counterBound, productionUid, influenceUid } = useFormSession();
	const panels = useContext(StudioFormPanelsContext);
	const influences = value ?? [];
	const validationIssues = useFormValidationIssues(value);
	const focusRequest = useFormValidationFocus(value);
	const selectedField =
		target === "duration"
			? ownerUid === productionUid
			: ownerUid === counterUid && counterBound === (target === "minimum" ? "min" : "max");
	const selectedIndex = selectedField
		? influences.findIndex(({ uid }) => uid === influenceUid)
		: -1;
	const title = {
		minimum: "Minimum influences",
		maximum: "Maximum influences",
		duration: "Duration influences",
	}[target];
	const openLabel = `View ${title.toLowerCase()}`;
	const openAction = `open ${title.toLowerCase()}`;
	if (onChangeFn === undefined)
		return (
			<StudioPanelOpenButton
				data-action={openAction}
				label={openLabel}
				count={influences.length}
			/>
		);

	const freshUidFn = () =>
		RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
	const onEditFn = (edit: editStudioCollectionFn.Edit<InfluenceSchema.Type>) => {
		const next = editStudioCollectionFn(influences, edit);
		onChangeFn(next.length === 0 ? undefined : next);
	};
	const appendFn = (modifier: InfluenceSchema.Type["modifier"]) =>
		onEditFn({
			type: "append",
			value: {
				uid: freshUidFn(),
				title: "",
				conditionUid: "",
				modifier,
			},
		});
	return (
		<StudioCollectionSelector
			dataUi="StudioInfluencesCollection"
			label={title}
			panel={
				panels === undefined
					? undefined
					: {
							initialOpen: selectedIndex >= 0,
							title,
							openLabel,
							openAction,
							entryTitle: "Influence",
							createLabel: "Create influence",
							icon: Sparkles,
						}
			}
			error={validationIssues[0]?.message}
			focusRequest={focusRequest}
			count={influences.length}
			initialSelectedIndex={Math.max(0, selectedIndex)}
			itemKeyFn={(index) => influences[index].uid}
			itemLabelFn={(index) => influences[index].title || `Influence ${index + 1}`}
			itemMetaFn={(index) => readInfluenceChangeLabelFn(influences[index].modifier, target)}
			itemSearchTermsFn={(index) => [
				influences[index].uid,
			]}
			renderItemContentFn={(index, label) => (
				<StudioCollectionOption
					label={label}
					icon={Sparkles}
				>
					<span className="text-xs text-subtle">
						{readInfluenceChangeLabelFn(influences[index].modifier, target)}
					</span>
				</StudioCollectionOption>
			)}
			addChoiceTitle="Create influence"
			addOptions={[
				{
					id: "multiplier",
					label: `Multiply ${target}`,
					description: `Scale the ${target} by a positive factor.`,
					icon: <X className="size-5" />,
					onSelectFn: () =>
						appendFn({
							type: "multiplier",
							multiplier: 1,
						}),
				},
				{
					id: "adjustment",
					label: target === "duration" ? "Add time" : `Adjust ${target}`,
					description: `Add or subtract a fixed amount from the ${target}.`,
					icon:
						target === "duration" ? (
							<Clock3 className="size-5" />
						) : (
							<Plus className="size-5" />
						),
					onSelectFn: () =>
						appendFn({
							type: "adjustment",
							adjust: 0,
						}),
				},
			]}
			onDuplicateFn={(index) =>
				onEditFn({
					type: "duplicate",
					index,
					copyFn: (influence) => ({
						...structuredClone(influence),
						uid: freshUidFn(),
					}),
				})
			}
			onMoveFn={(from, to) =>
				onEditFn({
					type: "move",
					from,
					to,
				})
			}
			onRemoveFn={(index) =>
				onEditFn({
					type: "remove",
					index,
				})
			}
		>
			{(index) => (
				<InfluenceFields
					value={influences[index]}
					target={target}
					validationIssues={readStudioFormValidationIssuesFn(validationIssues, [
						index,
					])}
					onChangeFn={(replacement) =>
						onEditFn({
							type: "replace",
							index,
							value: replacement,
						})
					}
				/>
			)}
		</StudioCollectionSelector>
	);
};
