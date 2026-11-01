import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { readSpaceDestinationLabelFn } from "~/space/fn/readSpaceDestinationLabelFn";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { match } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { ArrowRight, Gauge, ListMusic, Map as MapIcon, Tags } from "lucide-react";
import { StudioCollectionOption } from "~/studio-control/ui/StudioCollectionOption";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readLineConditionItemUidsFn } from "~/production-authoring/fn/readLineConditionItemUidsFn";
import { readOutcomePresentationFn } from "~/production-authoring/fn/readOutcomePresentationFn";
import { readCounterInputPresentationFn } from "~/production-authoring/fn/readCounterInputPresentationFn";
import { readConditionItemUidsFn } from "~/condition/fn/readConditionItemUidsFn";
import { OutcomeConditionFields } from "~/outcome/constant/OutcomeConditionFields";
import { selectItemsFn } from "~/item-definition/fn/selectItemsFn";

/** Keeps authored order and deduplicates references independently on each side. */
const readItemSidesFn = (
	line: ProductionDraft.Line,
	config: GameConfig,
	ownerItem: Pick<ItemSchema.Type, "uid" | "conditions" | "ruleSets" | "counters">,
	selfItemUid: string | null,
) => {
	const definitions = [
		...config.itemById.values(),
	];
	const inputs = new Set<string>();
	const groups = new Set<string>();
	const costs: string[] = [];
	const outputs = new Set<string>();
	const spaces = new Map<string, SpaceDestinationSchema.Type>();
	const resetDefinitions = new Set<string>();
	const playlists = new Set<string | undefined>();
	const actions: string[] = [];
	for (const input of line.input)
		match(input)
			.with(
				{
					type: "materials",
				},
				({ query }) => {
					match(query.selector)
						.with(
							{
								type: "group",
							},
							({ group }) => groups.add(group),
						)
						.otherwise(() => undefined);
					for (const item of selectItemsFn({
						items: definitions,
						selector: query.selector,
					}))
						inputs.add(item.uid);
				},
			)
			.with(
				{
					type: "counter",
				},
				(counter) => {
					const presentation = readCounterInputPresentationFn({
						input: counter,
						ownerItem,
						selfItemUid,
						items: config.itemById,
					});
					costs.push(`${presentation.label} · ${presentation.payerLabel}`);
				},
			)
			.exhaustive();
	for (const itemUid of readLineConditionItemUidsFn(line, ownerItem, definitions))
		inputs.add(itemUid);
	for (const set of line.outcome ?? []) {
		for (const itemUid of readConditionItemUidsFn(
			OutcomeConditionFields.map((field) => set[field]),
			ownerItem,
			definitions,
		))
			outputs.add(itemUid);
		for (const roll of set.roll) {
			for (const outcome of roll.outcome) {
				match(outcome)
					.with(
						{
							type: "item",
							subject: "self",
						},
						() => {
							actions.push("Drop Self");
						},
					)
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
							type: "order",
						},
						{
							type: "time",
						},
						{
							type: "atmosphere",
						},
						{
							type: "counter",
						},
						{
							type: "move",
						},
						{
							type: "restore",
						},
						{
							type: "remove",
						},
						(outcome) => {
							actions.push(
								readOutcomePresentationFn({
									outcome,
									selfItemUid,
									ownerItem,
									items: config.itemById,
									conditions: ownerItem.conditions,
									spaces: config.spaces,
									playlists: config.music?.playlists,
									atmospheres: config.atmospheres,
									readItemLabelFn: (itemUid, fallback) =>
										config.itemById.get(itemUid)?.title || fallback,
								}).label,
							);
						},
					)
					.with(
						{
							type: "item",
							subject: "item",
						},
						{
							type: "stack",
						},
						{
							type: "replace",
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
					ownerItem,
					definitions,
				))
					outputs.add(itemUid);
		}
	}
	return {
		groups: [
			...groups,
		],
		actions,
		costs,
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
	ownerItem,
	selfItemUid = null,
}: {
	readonly line: ProductionDraft.Line;
	readonly selfItemUid?: string | null;
	readonly ownerItem: Pick<ItemSchema.Type, "uid" | "conditions" | "ruleSets" | "counters">;
	readonly label: string;
	readonly items: GameConfig["itemById"];
}) => {
	const project = useStudioProject();
	const { inputs, groups, costs, outputs, spaces, resetDefinitions, playlists, actions } =
		readItemSidesFn(line, project.config, ownerItem, selfItemUid);
	return (
		<StudioCollectionOption label={label}>
			<span
				className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4"
				data-ui="ProductionLineOptionFlow"
			>
				<span className="flex min-w-0 flex-wrap items-center gap-2">
					{groups.map((group) => (
						<span
							key={group}
							className="flex min-w-0 items-center gap-1 text-xs text-subtle"
						>
							<Tags className="size-4 shrink-0 text-accent" />
							<span className="min-w-0 truncate">Group: {group}</span>
						</span>
					))}
					<ItemImages
						ids={inputs}
						items={items}
						emptyLabel={costs.length === 0 ? "No inputs" : ""}
					/>
					{costs.map((cost, index) => (
						<span
							key={`cost:${index}`}
							className="flex min-w-0 items-center gap-1 text-xs text-subtle"
						>
							<Gauge className="size-4 shrink-0 text-accent" />
							<span className="min-w-0 truncate">{cost}</span>
						</span>
					))}
				</span>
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
		</StudioCollectionOption>
	);
};
