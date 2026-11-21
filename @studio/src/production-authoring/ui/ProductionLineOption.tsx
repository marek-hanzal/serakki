// long-file: 417 lines; one line preview: the private reference reader collects exactly the selectors, Spaces, playlists and actions this option renders as compact chips.
import type { z } from "zod";
import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import { readOutcomeSetsFn } from "~studio/outcome/fn/readOutcomeSetsFn";
import { readOutcomeRollsFn } from "~studio/outcome/fn/readOutcomeRollsFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { readSpaceDestinationLabelFn } from "~studio/space/fn/readSpaceDestinationLabelFn";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { match, P } from "ts-pattern";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { ArrowRight, Asterisk, ListMusic, Map as MapIcon, Tags } from "lucide-react";
import { StudioCollectionOption } from "~studio/studio-control/ui/StudioCollectionOption";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readOutcomePresentationFn } from "~studio/production-authoring/fn/readOutcomePresentationFn";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

/** Preview authored selectors without expanding Group or Any into catalogue members. */
const readConditionSelectorsFn = (
	conditionUids: readonly number[],
	catalog: Pick<ItemSchema.Type, "conditions">,
): readonly SelectorSchema.Type[] =>
	[
		...new Set(conditionUids),
	].flatMap((conditionUid) => {
		const condition = catalog.conditions.find(({ uid }) => uid === conditionUid);
		if (condition === undefined) return [];
		return readConditionNodesFn(condition.root).flatMap(({ node }) =>
			match(node)
				.returnType<readonly SelectorSchema.Type[]>()
				.with(
					{
						query: P.select(),
					},
					({ selector }) => [
						selector,
					],
				)
				.with(
					{
						type: "pattern",
					},
					({ cells }) =>
						cells.flatMap(({ expect }) =>
							match(expect)
								.with("empty", () => [])
								.otherwise((selector) => [
									selector,
								]),
						),
				)
				.otherwise(() => []),
		);
	});

/** Keeps each side's authored references without enumerating selector matches. */
const readItemSidesFn = (
	line: ProductionDraft.Line,
	config: GameConfig,
	ownerItem: Pick<ItemSchema.Type, "uid" | "title" | "conditions" | "counters">,
	selfItemUid: number | null,
) => {
	const inputs: SelectorSchema.Type[] = [];
	const outputs: SelectorSchema.Type[] = [];
	const spaces = new Map<string, z.infer<typeof SpaceDestinationSchema>>();
	const resetDefinitions = new Set<number>();
	const playlists = new Set<number>();
	const actions: string[] = [];
	for (const input of line.input) inputs.push(input.query.selector);
	for (const set of readOutcomeSetsFn(line.outcome)) {
		outputs.push(
			...match(set)
				.with(
					{
						available: P.number,
					},
					({ available }) =>
						readConditionSelectorsFn(
							[
								available,
							],
							ownerItem,
						),
				)
				.otherwise(() => []),
		);
		for (const roll of readOutcomeRollsFn(set)) {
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
							type: P.union("counter", "counter-transfer"),
						},

						{
							type: "move",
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
									counters: config.counters,
									groups: config.groups,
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
							type: "replace",
						},
						({ itemUid }) => {
							outputs.push({
								type: "item",
								itemUid,
							});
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
			for (const drop of roll.outcome) {
				outputs.push(
					...readConditionSelectorsFn(
						drop.available === undefined
							? []
							: [
									drop.available,
								],
						ownerItem,
					),
				);
			}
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
		inputs,
		outputs,
	};
};

/** Only an exact Item selector has an artwork; broad selections remain compact labels. */
const SelectorReferences = ({
	groups,
	selectors,
	items,
	emptyLabel,
}: {
	readonly groups: GameConfig["groups"];
	readonly selectors: readonly SelectorSchema.Type[];
	readonly items: GameConfig["itemById"];
	readonly emptyLabel: string;
}) => {
	const references = new Map(
		selectors.map(
			(selector) =>
				[
					match(selector)
						.with(
							{
								type: "item",
							},
							({ itemUid }) => `item:${itemUid}`,
						)
						.with(
							{
								type: "group",
							},
							({ groupUid }) => `group:${groupUid}`,
						)
						.with(
							{
								type: "any",
							},
							() => "any",
						)
						.exhaustive(),
					selector,
				] as const,
		),
	);
	return references.size === 0 ? (
		emptyLabel !== "" && <span className="text-xs text-subtle">({emptyLabel})</span>
	) : (
		<span className="flex min-w-0 flex-wrap items-center gap-2">
			{[
				...references,
			].map(([key, selector]) =>
				match(selector)
					.with(
						{
							type: "item",
						},
						({ itemUid }) => (
							<StudioItemThumbnail
								key={key}
								className="rounded-md"
								size="md"
								materialUid={items.get(itemUid)?.artwork.materialUid ?? 0}
							/>
						),
					)
					.with(
						{
							type: "group",
						},
						({ groupUid }) => (
							<span
								key={key}
								className="flex min-w-0 items-center gap-1 text-xs text-muted"
							>
								<Tags className="size-4 shrink-0 text-accent" />
								<span className="truncate">
									[Group —{" "}
									{groups.find(({ uid }) => uid === groupUid)?.title ??
										"Choose a Group"}
									]
								</span>
							</span>
						),
					)
					.with(
						{
							type: "any",
						},
						() => (
							<span
								key={key}
								className="flex items-center gap-1 text-xs text-muted"
							>
								<Asterisk className="size-4 shrink-0 text-accent" />
								[Any]
							</span>
						),
					)
					.exhaustive(),
			)}
		</span>
	);
};

/** Identifies a line and previews its authored input/rule and outcome references. */
export const ProductionLineOption = ({
	line,
	label,
	items,
	ownerItem,
	selfItemUid = ownerItem.uid,
}: {
	readonly line: ProductionDraft.Line;
	readonly selfItemUid?: number | null;
	readonly ownerItem: Pick<ItemSchema.Type, "uid" | "title" | "conditions" | "counters">;
	readonly label: string;
	readonly items: GameConfig["itemById"];
}) => {
	const project = useStudioProject();
	const { inputs, outputs, spaces, resetDefinitions, playlists, actions } = readItemSidesFn(
		line,
		project.config,
		ownerItem,
		selfItemUid,
	);
	return (
		<StudioCollectionOption label={label}>
			<span
				className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4"
				data-ui="ProductionLineOptionFlow"
			>
				<span className="flex min-w-0 flex-wrap items-center gap-2">
					<SelectorReferences
						groups={project.config.groups}
						selectors={inputs}
						items={items}
						emptyLabel="No inputs"
					/>
				</span>
				<ArrowRight className="size-4 shrink-0 text-subtle" />
				<span className="flex min-w-0 items-center justify-end gap-2">
					{actions.length === 0 ? null : (
						<span className="text-xs text-subtle">{actions.join(" · ")}</span>
					)}
					{playlists.map((uid) => (
						<span
							key={uid}
							className="flex items-center gap-1 text-xs text-subtle"
						>
							<ListMusic className="size-4" />
							{project.config.music?.playlists[uid]?.title ?? "Playlist not found."}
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
					<SelectorReferences
						groups={project.config.groups}
						selectors={outputs}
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
