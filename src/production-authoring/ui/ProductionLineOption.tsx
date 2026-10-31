import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { readSpaceDestinationLabelFn } from "~/space/fn/readSpaceDestinationLabelFn";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { match } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { ArrowRight, ListMusic, Map as MapIcon, Sparkles } from "lucide-react";
import { StudioCollectionOption } from "~/studio-control/ui/StudioCollectionOption";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { ProductionLineBadges } from "~/production-authoring/ui/ProductionLineBadges";
import { readLineConditionItemUidsFn } from "~/production-authoring/fn/readLineConditionItemUidsFn";
import { readOutcomePresentationFn } from "~/production-authoring/fn/readOutcomePresentationFn";
import { readConditionItemUidsFn } from "~/condition/fn/readConditionItemUidsFn";
import { OutcomeConditionFields } from "~/outcome/constant/OutcomeConditionFields";

/** Keeps authored order and deduplicates references independently on each side. */
const readItemSidesFn = (line: ProductionDraft.Line, config: GameConfig) => {
	const inputs = new Set<string>();
	const outputs = new Set<string>();
	const spaces = new Map<string, SpaceDestinationSchema.Type>();
	const resetDefinitions = new Set<string>();
	const playlists = new Set<string | undefined>();
	const actions: string[] = [];
	for (const input of line.input) inputs.add(input.query.selector.itemUid);
	for (const itemUid of readLineConditionItemUidsFn(line, config)) inputs.add(itemUid);
	for (const set of line.outcome ?? []) {
		for (const itemUid of readConditionItemUidsFn(
			OutcomeConditionFields.map((field) => set[field]),
			config,
		))
			outputs.add(itemUid);
		for (const roll of set.roll) {
			for (const outcome of roll.outcome) {
				match(outcome)
					.with(
						{
							type: "playlist",
						},
						({ playlistUid }) => {
							playlists.add(playlistUid);
						},
					)
					.with(
						{
							type: "move",
						},
						{
							type: "restore",
						},
						(outcome) => {
							actions.push(
								readOutcomePresentationFn({
									outcome,
									conditions: config.conditions,
									spaces: config.spaces,
									playlists: config.music?.playlists,
									readItemLabelFn: (itemUid, fallback) =>
										config.itemById.get(itemUid)?.title || fallback,
								}).label,
							);
						},
					)
					.with(
						{
							type: "item",
						},
						{
							type: "stack",
						},
						({ itemUid }) => {
							outputs.add(itemUid);
						},
					)
					.with(
						{
							type: "space",
						},
						({ space }) => {
							spaces.set(
								JSON.stringify(
									space === "previous"
										? [
												"previous",
											]
										: [
												space.type,
												space.spaceUid,
											],
								),
								space,
							);
						},
					)
					.with(
						{
							type: "space-reset",
						},
						({ spaceUid, targetSpaceUid }) => {
							resetDefinitions.add(spaceUid);
							if (targetSpaceUid !== undefined)
								spaces.set(
									JSON.stringify([
										"space",
										targetSpaceUid,
									]),
									{
										type: "space",
										spaceUid: targetSpaceUid,
									},
								);
						},
					)
					.exhaustive();
			}
			for (const drop of roll.outcome)
				for (const itemUid of readConditionItemUidsFn(
					OutcomeConditionFields.map((field) => drop[field]),
					config,
				))
					outputs.add(itemUid);
		}
	}
	return {
		actions,
		playlists: [
			...playlists,
		],
		resetDefinitions: [
			...resetDefinitions,
		],
		spaces: [
			...spaces.values(),
		],
		inputs: [
			...inputs,
		],
		outputs: [
			...outputs,
		],
	};
};

const ItemImages = ({
	ids,
	items,
	emptyLabel,
}: {
	readonly ids: readonly string[];
	readonly items: GameConfig["itemById"];
	readonly emptyLabel: string;
}) =>
	ids.length === 0 ? (
		emptyLabel !== "" && <span className="text-xs text-subtle">({emptyLabel})</span>
	) : (
		<span className="flex min-w-0 flex-wrap items-center gap-1">
			{ids.map((id) => (
				<StudioItemThumbnail
					key={id}
					className="rounded-md"
					size="md"
					materialUid={items.get(id)?.artwork.materialUid ?? ""}
				/>
			))}
		</span>
	);

/** Identifies a line and previews its authored input/rule and outcome references. */
export const ProductionLineOption = ({
	line,
	label,
	items,
}: {
	readonly line: ProductionDraft.Line;
	readonly label: string;
	readonly items: GameConfig["itemById"];
}) => {
	const project = useStudioProject();
	const { inputs, outputs, spaces, resetDefinitions, playlists, actions } = readItemSidesFn(
		line,
		project.config,
	);
	return (
		<StudioCollectionOption
			label={label}
			details={<ProductionLineBadges line={line} />}
		>
			<span
				className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4"
				data-ui="ProductionLineOptionFlow"
			>
				<ItemImages
					ids={inputs}
					items={items}
					emptyLabel="No inputs"
				/>
				<ArrowRight className="size-4 shrink-0 text-subtle" />
				<span className="flex min-w-0 items-center justify-end gap-2">
					{actions.length === 0 ? null : (
						<span className="text-xs text-subtle">{actions.join(" · ")}</span>
					)}
					{playlists.map((uid) => (
						<span
							key={uid ?? ""}
							className="flex items-center gap-1 text-xs text-subtle"
						>
							<ListMusic className="size-4" />
							{uid === undefined
								? "Global playlist"
								: (project.config.music?.playlists?.[uid]?.title ??
									"Playlist not found.")}
						</span>
					))}
					{resetDefinitions.map((uid) => (
						<span
							key={uid}
							className="flex items-center gap-1 text-xs text-subtle"
						>
							<MapIcon className="size-4" />
							{project.config.spaces?.find((space) => space.uid === uid)?.title ??
								uid}
						</span>
					))}
					{spaces.map((space) => (
						<span
							key={JSON.stringify(space)}
							className="text-xs text-subtle"
						>
							{readSpaceDestinationLabelFn(space, project.config.spaces)}
						</span>
					))}
					<ItemImages
						ids={outputs}
						items={items}
						emptyLabel={
							spaces.length === 0 &&
							resetDefinitions.length === 0 &&
							playlists.length === 0 &&
							actions.length === 0
								? "No outcomes"
								: ""
						}
					/>
				</span>
			</span>
			{(line.influences?.length ?? 0) > 0 ? (
				<span
					className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-subtle"
					data-ui="ProductionLineOptionInfluences"
				>
					<Sparkles className="size-4 shrink-0" />
					{line.influences
						?.map(
							(influenceUid) =>
								project.config.influences.find(({ uid }) => uid === influenceUid)
									?.title ?? "Influence not found.",
						)
						.join(" · ")}
				</span>
			) : null}
		</StudioCollectionOption>
	);
};
