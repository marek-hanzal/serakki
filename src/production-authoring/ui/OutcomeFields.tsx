import { Markdown } from "~/ui/ui/Markdown";
import type { ReactNode } from "react";
import { AuthoredSpaceSchema } from "~/space/schema/AuthoredSpaceSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { match } from "ts-pattern";
import { StudioItemReferenceControl } from "~/authoring-form/ui/StudioItemReferenceControl";
import { SpaceDestinationControl } from "~/authoring-form/ui/SpaceDestinationControl";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import type { SpaceOutcomeSchema } from "~/outcome/schema/SpaceOutcomeSchema";
import type { TemplateOutcomeSchema } from "~/outcome/schema/TemplateOutcomeSchema";
import type { MoveOutcomeSchema } from "~/outcome/schema/MoveOutcomeSchema";
import type { PlaylistOutcomeSchema } from "~/outcome/schema/PlaylistOutcomeSchema";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { ListMusic } from "lucide-react";
import { BoardDistancePresentation } from "~/item-query/ui/BoardDistancePresentation";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { QuantityControl } from "~/production-authoring/ui/QuantityControl";
import { RulesControl } from "~/production-authoring/ui/RulesControl";
import { TemplateSelector } from "~/template-authoring/ui/TemplateSelector";

import { LinkButton } from "~/ui/ui/LinkButton";
import { SectionEnd } from "~/ui/ui/SectionEnd";

interface OutcomeFieldProps<Value extends ProductionDraft.Outcome> {
	readonly onChangeFn: (outcome: ProductionDraft.Outcome) => void;
	readonly value: Value;
}

const OutcomeTargetSpaceControl = ({
	onChangeFn,
	value,
	description,
}: OutcomeFieldProps<
	ProductionDraft.Outcome<ItemOutcomeSchema.Type | TemplateOutcomeSchema.Type>
> & {
	readonly description: ReactNode;
}) => {
	const validationIssues = useFormValidationIssues(value);
	return (
		<StudioNumberControl
			label="Target space"
			description={description}
			required={false}
			min={0}
			max={AuthoredSpaceSchema.maxValue ?? undefined}
			value={value.space ?? Number.NaN}
			clearLabel="Clear"
			error={readStudioFormValidationErrorFn(validationIssues, "space")}
			onChangeFn={(space) => {
				if (Number.isNaN(space)) {
					if (value.type === "item") {
						const { space: _space, position: _position, ...next } = value;
						onChangeFn(next);
						return;
					}
					const { space: _space, ...next } = value;
					onChangeFn(next);
					return;
				}
				onChangeFn({
					...value,
					space,
				});
			}}
		/>
	);
};

const ItemOutcomeFields = ({
	onChangeFn,
	value,
}: OutcomeFieldProps<ProductionDraft.Outcome<ItemOutcomeSchema.Type>>) => {
	const validationIssues = useFormValidationIssues(value);
	const onChangePositionFn = (axis: "x" | "y", coordinate: number) => {
		if (value.space === undefined || value.placement !== "drop") return;
		const position = {
			x: value.position?.x ?? Number.NaN,
			y: value.position?.y ?? Number.NaN,
			[axis]: coordinate,
		};
		if (Number.isNaN(position.x) && Number.isNaN(position.y)) {
			const { position: _position, ...next } = value;
			onChangeFn(next);
			return;
		}
		onChangeFn({
			...value,
			space: value.space,
			placement: value.placement,
			position,
		});
	};
	return (
		<>
			<StudioItemReferenceControl
				error={readStudioFormValidationErrorFn(validationIssues, "itemUid")}
				label="Item"
				value={value.itemUid}
				onChangeFn={(itemUid) =>
					onChangeFn({
						...value,
						itemUid,
					})
				}
			/>
			<QuantityControl
				minimumError={readStudioFormValidationErrorFn(validationIssues, "quantity", "min")}
				maximumError={readStudioFormValidationErrorFn(validationIssues, "quantity", "max")}
				value={value.quantity}
				onChangeFn={(quantity) =>
					onChangeFn({
						...value,
						quantity,
					})
				}
			/>
			<OutcomeTargetSpaceControl
				value={value}
				onChangeFn={onChangeFn}
				description={
					<Markdown>
						{
							"Leave empty to place output around its origin. Set a world Space from 0 to 9999 to place output on that Board without navigating the player. Local drops use a return portal or the Board's center unless you set a drop origin.\n\nIf the complete output cannot fit, ordinary job completion waits and retries. Terminal discard rules still apply.\n"
						}
					</Markdown>
				}
			/>
			{value.space === undefined || value.placement !== "drop" ? null : (
				<div
					className="grid gap-2"
					data-ui="OutcomeDropOriginFields"
				>
					<div className="grid grid-cols-2 gap-x-[var(--ak-panel-padding)]">
						<StudioNumberControl
							label="Drop origin X"
							required={value.position !== undefined}
							min={0}
							value={value.position?.x ?? Number.NaN}
							clearLabel="Clear"
							error={readStudioFormValidationErrorFn(
								validationIssues,
								"position",
								"x",
							)}
							onChangeFn={(coordinate) => onChangePositionFn("x", coordinate)}
						/>
						<StudioNumberControl
							label="Drop origin Y"
							required={value.position !== undefined}
							min={0}
							value={value.position?.y ?? Number.NaN}
							clearLabel="Clear"
							error={readStudioFormValidationErrorFn(
								validationIssues,
								"position",
								"y",
							)}
							onChangeFn={(coordinate) => onChangePositionFn("y", coordinate)}
						/>
					</div>
					<Markdown>
						{
							"Leave both coordinates empty to use a return portal or the target Board's center. Set both X and Y to choose a zero-based drop origin.\n\nSaving checks the target Board's dimensions, never whether the cell is occupied. Items use ordinary nearby placement, including after the target Board changes. Capacity and terminal discard rules still apply.\n"
						}
					</Markdown>
				</div>
			)}
		</>
	);
};

const SpaceOutcomeFields = ({
	onChangeFn,
	value,
}: OutcomeFieldProps<ProductionDraft.Outcome<SpaceOutcomeSchema.Type>>) => {
	const validationIssues = useFormValidationIssues(value);
	if (value.space === "previous") return null;
	const onPickRandomSpaceFn = () =>
		onChangeFn({
			...value,
			space: Math.floor(Math.random() * 897) + 128,
		});
	return (
		<SpaceDestinationControl
			kindEditable={false}
			error={readStudioFormValidationErrorFn(validationIssues, "space")}
			value={value.space}
			onChangeFn={(space) =>
				onChangeFn({
					...value,
					space,
				})
			}
			trailing={
				<LinkButton
					data-action="pick random space"
					className="whitespace-nowrap"
					onClick={onPickRandomSpaceFn}
				>
					Pick random space
				</LinkButton>
			}
		/>
	);
};

const MoveOutcomeFields = ({
	onChangeFn,
	value,
}: OutcomeFieldProps<ProductionDraft.Outcome<MoveOutcomeSchema.Type>>) => {
	const descriptions = {
		close: "Choose a cell exactly 1 step away, including diagonals.",
		"near-close": "Choose a cell 1 or 2 steps away, including diagonals.",
		near: "Choose a cell exactly 2 steps away, including diagonals.",
		far: "Choose any other cell on this Board.",
	} as const;
	return (
		<StudioChoiceControl
			label="Move range"
			value={value.distance}
			options={(
				[
					"close",
					"near-close",
					"near",
					"far",
				] as const
			).map((distance) => ({
				value: distance,
				label: BoardDistancePresentation[distance].label,
				description: <Markdown>{descriptions[distance]}</Markdown>,
			}))}
			onChangeFn={(distance) =>
				onChangeFn({
					...value,
					distance,
				})
			}
		/>
	);
};

const TemplateOutcomeFields = ({
	onChangeFn,
	value,
}: OutcomeFieldProps<ProductionDraft.Outcome<TemplateOutcomeSchema.Type>>) => {
	const project = useStudioProject();
	const validationIssues = useFormValidationIssues(value);
	return (
		<div className="grid min-w-0 grid-cols-2 gap-x-[var(--ak-panel-padding)]">
			<TemplateSelector
				templates={project.config.templates ?? []}
				value={value.templateUid}
				error={readStudioFormValidationErrorFn(validationIssues, "templateUid")}
				onChangeFn={(templateUid) =>
					onChangeFn({
						...value,
						templateUid,
					})
				}
			/>
			<OutcomeTargetSpaceControl
				value={value}
				onChangeFn={onChangeFn}
				description={
					<Markdown>
						{
							"Leave empty to replace the outcome origin space. Set a number to replace or create that exact space instead.\n"
						}
					</Markdown>
				}
			/>
		</div>
	);
};

const PlaylistOutcomeFields = ({
	onChangeFn,
	value,
}: OutcomeFieldProps<ProductionDraft.Outcome<PlaylistOutcomeSchema.Type>>) => {
	const project = useStudioProject();

	const validationIssues = useFormValidationIssues(value);
	return (
		<StudioSearchCombobox
			label="Playlist"
			placeholder="Search playlists…"
			emptyLabel="No matching playlists"
			displaySelectedLabel
			value={value.playlistUid ?? ""}
			error={readStudioFormValidationErrorFn(validationIssues, "playlistUid")}
			options={[
				{
					id: "",
					label: "Global playlist",
					terms: [
						"global",
					],
				},
				...Object.entries(project.config.music?.playlists ?? {}).map(([id, playlist]) => ({
					id,
					label: playlist.title,
					terms: [
						playlist.title,
					],
				})),
			]}
			onChangeFn={(playlistUid) => {
				if (playlistUid === "") {
					const { playlistUid: _playlistUid, ...next } = value;
					onChangeFn(next);
				} else
					onChangeFn({
						...value,
						playlistUid,
					});
			}}
			renderPreviewFn={() => <ListMusic className="size-5 text-accent" />}
		/>
	);
};

export const OutcomeFields = ({
	initialRuleIndex,
	initialWhenIndex,
	onChangeFn,
	value,
}: {
	readonly onChangeFn: (outcome: ProductionDraft.Outcome) => void;
	readonly initialRuleIndex?: number;
	readonly initialWhenIndex?: number;
	readonly value: ProductionDraft.Outcome;
}) => (
	<div className="grid gap-3">
		{match(value)
			.with(
				{
					type: "playlist",
				},
				(outcome) => (
					<PlaylistOutcomeFields
						value={outcome}
						onChangeFn={onChangeFn}
					/>
				),
			)
			.with(
				{
					type: "move",
				},
				(outcome) => (
					<MoveOutcomeFields
						value={outcome}
						onChangeFn={onChangeFn}
					/>
				),
			)
			.with(
				{
					type: "item",
				},
				(outcome) => (
					<ItemOutcomeFields
						value={outcome}
						onChangeFn={onChangeFn}
					/>
				),
			)
			.with(
				{
					type: "space",
				},
				(outcome) => (
					<SpaceOutcomeFields
						value={outcome}
						onChangeFn={onChangeFn}
					/>
				),
			)
			.with(
				{
					type: "template",
				},
				(outcome) => (
					<TemplateOutcomeFields
						value={outcome}
						onChangeFn={onChangeFn}
					/>
				),
			)
			.exhaustive()}
		<SectionEnd />
		<RulesControl
			initialRuleIndex={initialRuleIndex}
			initialWhenIndex={initialWhenIndex}
			rules={value.rules}
			description={<Markdown>Outcome rules help</Markdown>}
			allowedTypes={[
				"enable",
				"disable",
			]}
			onChangeFn={(rules) =>
				onChangeFn({
					...value,
					rules,
				})
			}
		/>
	</div>
);
