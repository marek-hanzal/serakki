import { Effect } from "effect";
import { Radar } from "lucide-react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { duplicateLineFn } from "~/production-authoring/fn/duplicateLineFn";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import { ReactionFields } from "~/reaction/ui/ReactionFields";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";
import { StudioCollectionOption } from "~/studio-control/ui/StudioCollectionOption";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";

/** Item and Space share the list and edit panels while keeping their own drafts. */
export const ReactionCollectionControl = ({
	value,
	error,
	onChangeFn,
}: {
	readonly value?: readonly ProductionDraft.Reaction[];
	readonly error?: string;
	readonly onChangeFn: (value: ProductionDraft.Reaction[]) => void;
}) => {
	const { definitions, selection } = useLineAuthoring();
	const reactions = value ?? [];
	const issues = useFormValidationIssues(value);
	const focusRequest = useFormValidationFocus(value);
	const selectedIndex = reactions.findIndex(({ uid }) => uid === selection.reactionUid);
	const freshUidFn = () =>
		RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
	const onEditFn = (edit: editStudioCollectionFn.Edit<ProductionDraft.Reaction>) =>
		onChangeFn(editStudioCollectionFn(reactions, edit));
	return (
		<StudioCollectionSelector
			key={selection.reactionUid}
			dataUi="StudioReactionsCollection"
			label="Reactions"
			panel={{
				root: true,
				title: "Reactions",
				entryTitle: "Reaction",
				createLabel: "Create reaction",
				icon: Radar,
				initialOpen: selectedIndex >= 0,
			}}
			addChoiceTitle="Create reaction"
			count={reactions.length}
			initialSelectedIndex={Math.max(0, selectedIndex)}
			error={error}
			focusRequest={focusRequest}
			itemLabelFn={(index) => reactions[index].title || `Reaction ${index + 1}`}
			itemSearchTermsFn={(index) => {
				const reaction = reactions[index];
				return [
					reaction.uid,
					reaction.conditionUid,
					definitions.conditions.find(
						(condition) => condition.uid === reaction.conditionUid,
					)?.title ?? "",
					...(reaction.type === "sequence" ? [] : reaction.lines).flatMap(
						({ uid, title }) => [
							uid,
							title,
						],
					),
				];
			}}
			renderItemContentFn={(index, label) => {
				const reaction = reactions[index];
				const count =
					reaction.type === "sequence" ? reaction.outcome.length : reaction.lines.length;
				const action = reaction.type === "sequence" ? "Outcome" : "Line";
				return (
					<StudioCollectionOption
						label={label}
						icon={Radar}
						details={
							count === 0 ? undefined : `${count} ${action}${count === 1 ? "" : "s"}`
						}
					>
						<span className="truncate text-xs text-subtle">
							{definitions.conditions.find(
								(condition) => condition.uid === reaction.conditionUid,
							)?.title || "Choose a Condition"}
						</span>
					</StudioCollectionOption>
				);
			}}
			onAddFn={() =>
				onEditFn({
					type: "append",
					value: {
						uid: freshUidFn(),
						title: "",
						conditionUid: "",
						lines: [],
					},
				})
			}
			onDuplicateFn={(index) =>
				onEditFn({
					type: "duplicate",
					index,
					copyFn: (reaction) => {
						const uid = freshUidFn();
						return reaction.type === "sequence"
							? {
									...structuredClone(reaction),
									uid,
								}
							: {
									...reaction,
									uid,
									lines: reaction.lines.map((candidate) =>
										duplicateLineFn(candidate, freshUidFn()),
									),
								};
					},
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
				<ReactionFields
					value={reactions[index]}
					initialOutcomeIndex={
						reactions[index].uid === selection.reactionUid
							? selection.outcomeIndex
							: undefined
					}
					validationIssues={readStudioFormValidationIssuesFn(issues, [
						index,
					])}
					onChangeFn={(value) =>
						onEditFn({
							type: "replace",
							index,
							value,
						})
					}
				/>
			)}
		</StudioCollectionSelector>
	);
};
