import { Clock3, Plus, Sparkles, X } from "lucide-react";
import { useContext, useMemo } from "react";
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

interface InfluenceCollectionControlProps {
	readonly value?: readonly InfluenceSchema.Type[];
	readonly consumer:
		| {
				readonly type: "duration";
		  }
		| {
				readonly type: "counter";
				readonly min?: number;
				readonly max?: number;
		  };
	readonly error?: string;
	readonly onChangeFn: (value: InfluenceSchema.Type[] | undefined) => void;
}

/** Each consumer owns its changes; the shared chooser offers only supported modifiers. */
export const InfluenceCollectionControl = ({
	value,
	consumer,
	error,
	onChangeFn,
}: InfluenceCollectionControlProps) => {
	const { influenceUid } = useFormSession();
	const panels = useContext(StudioFormPanelsContext);
	const influences = value ?? [];
	const validationIssues = useFormValidationIssues(value);
	const focusRequest = useFormValidationFocus(value);
	const freshUidFn = () =>
		RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
	const onEditFn = (edit: editStudioCollectionFn.Edit<InfluenceSchema.Type>) => {
		const next = editStudioCollectionFn(influences, edit);
		onChangeFn(next.length === 0 ? undefined : next);
	};
	const addOptions = useMemo(() => {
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
		return consumer.type === "duration"
			? [
					{
						id: "duration-multiplier",
						label: "Multiply duration",
						description: "Scale this Production's duration by a positive factor.",
						icon: <X className="size-5" />,
						onSelectFn: () =>
							appendFn({
								type: "duration-multiplier",
								multiplier: 1,
							}),
					},
					{
						id: "duration-adjustment",
						label: "Add time",
						description: "Add or subtract a fixed amount of time from this Production.",
						icon: <Clock3 className="size-5" />,
						onSelectFn: () =>
							appendFn({
								type: "duration-adjustment",
								adjustMs: 0,
							}),
					},
				]
			: (
					[
						"min",
						"max",
					] as const
				)
					.filter((bound) => consumer[bound] !== undefined)
					.flatMap((bound) => [
						{
							id: `counter-${bound}-multiplier`,
							label: `Multiply ${bound === "min" ? "minimum" : "maximum"}`,
							description: "Scale this Counter bound by a positive factor.",
							icon: <X className="size-5" />,
							onSelectFn: () =>
								appendFn({
									type: "counter-multiplier",
									bound,
									multiplier: 1,
								}),
						},
						{
							id: `counter-${bound}-adjustment`,
							label: `Adjust ${bound === "min" ? "minimum" : "maximum"}`,
							description: "Raise or lower this Counter bound by a fixed amount.",
							icon: <Plus className="size-5" />,
							onSelectFn: () =>
								appendFn({
									type: "counter-adjustment",
									bound,
									adjust: 0,
								}),
						},
					]);
	}, [
		consumer,
		value,
		onChangeFn,
	]);
	return (
		<div
			className="grid min-w-0 gap-4"
			data-ui="InfluenceCollectionControl"
		>
			<StudioCollectionSelector
				dataUi="StudioInfluencesCollection"
				label="Influences"
				panel={
					panels === undefined
						? undefined
						: {
								initialOpen: influences.some(({ uid }) => uid === influenceUid),
								title: "Influences",
								openLabel: "View influences",
								openAction: "open influences",
								entryTitle: "Influence",
								createLabel: "Create influence",
								icon: Sparkles,
							}
				}
				error={error}
				focusRequest={focusRequest}
				count={influences.length}
				initialSelectedIndex={Math.max(
					0,
					influences.findIndex(({ uid }) => uid === influenceUid),
				)}
				itemLabelFn={(index) => influences[index].title || `Influence ${index + 1}`}
				itemMetaFn={(index) => readInfluenceChangeLabelFn(influences[index].modifier)}
				itemSearchTermsFn={(index) => [
					influences[index].uid,
				]}
				renderItemContentFn={(index, label) => (
					<StudioCollectionOption
						label={label}
						icon={Sparkles}
					>
						<span className="text-xs text-subtle">
							{readInfluenceChangeLabelFn(influences[index].modifier)}
						</span>
					</StudioCollectionOption>
				)}
				addChoiceTitle="Create influence"
				addOptions={addOptions.length === 0 ? undefined : addOptions}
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
		</div>
	);
};
