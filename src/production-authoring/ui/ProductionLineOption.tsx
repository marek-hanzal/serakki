import { readOutcomeConditionsFn } from "~/outcome/fn/readOutcomeConditionsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { readSpaceDestinationLabelFn } from "~/space/fn/readSpaceDestinationLabelFn";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { match, P } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { ArrowRight, Asterisk, Gauge, ListMusic, Map as MapIcon, Tags } from "lucide-react";
import { StudioCollectionOption } from "~/studio-control/ui/StudioCollectionOption";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import { readOutcomePresentationFn } from "~/production-authoring/fn/readOutcomePresentationFn";
import { readCounterInputPresentationFn } from "~/production-authoring/fn/readCounterInputPresentationFn";
import { OutcomeConditionFields } from "~/outcome/constant/OutcomeConditionFields";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

/** Preview authored selectors without expanding Group or Any into catalogue members. */
const readConditionSelectorsFn = (
	conditionUids: readonly string[],
	catalog: Pick<ItemSchema.Type, "conditions">,
): readonly SelectorSchema.Type[] =>
	[
		...new Set(conditionUids),
	].flatMap(
		(conditionUid) =>
			catalog.conditions
				.find(({ uid }) => uid === conditionUid)
				?.ruleSets.flatMap(({ rules }) =>
					rules.flatMap((rule) =>
						match(rule)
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
											.with("empty", "occupied", () => [])
											.otherwise((selector) => [
												selector,
											]),
									),
							)
							.with(
								{
									type: "counter",
									target: {
										type: "query",
									},
								},
								({ target }) => [
									target.query.selector,
								],
							)
							.otherwise(() => []),
					),
				) ?? [],
	);

/** Keeps each side's authored references without enumerating selector matches. */
const readItemSidesFn = (
	line: ProductionDraft.Line,
	config: GameConfig,
	ownerItem: Pick<ItemSchema.Type, "uid" | "title" | "conditions" | "counters">,
	selfItemUid: string | null,
) => {
	const inputs: SelectorSchema.Type[] = [];
	const costs: string[] = [];
	const outputs: SelectorSchema.Type[] = [];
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
				({ query }) => inputs.push(query.selector),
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
	inputs.push(
		...readConditionSelectorsFn(
			LineConditionFields.map((field) => line[field]),
			ownerItem,
		),
	);
	for (const set of readOutcomeSetsFn(line.outcome)) {
		outputs.push(
			...match(set)
				.with(
					{
						enable: P.string,
						disable: P.string,
					},
					(gated) =>
						readConditionSelectorsFn(
							OutcomeConditionFields.map((field) => gated[field]),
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
							type: "counter",
						},
						{
							type: "lock",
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
				const gates = readOutcomeConditionsFn(drop);
				outputs.push(
					...readConditionSelectorsFn(
						gates === undefined
							? []
							: OutcomeConditionFields.map((field) => gates[field]),
						ownerItem,
					),
				);
			}
		}
	}
	return {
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
		inputs,
		outputs,
	};
};

/** Only an exact Item selector has an artwork; broad selections remain compact labels. */
const SelectorReferences = ({
	selectors,
	items,
	emptyLabel,
}: {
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
							({ group }) => `group:${group}`,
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
								materialUid={items.get(itemUid)?.artwork.materialUid ?? ""}
							/>
						),
					)
					.with(
						{
							type: "group",
						},
						({ group }) => (
							<span
								key={key}
								className="flex min-w-0 items-center gap-1 text-xs text-muted"
							>
								<Tags className="size-4 shrink-0 text-accent" />
								<span className="truncate">
									[Group — {group || "Choose a Group"}]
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
	selfItemUid = null,
}: {
	readonly line: ProductionDraft.Line;
	readonly selfItemUid?: string | null;
	readonly ownerItem: Pick<ItemSchema.Type, "uid" | "title" | "conditions" | "counters">;
	readonly label: string;
	readonly items: GameConfig["itemById"];
}) => {
	const project = useStudioProject();
	const { inputs, costs, outputs, spaces, resetDefinitions, playlists, actions } =
		readItemSidesFn(line, project.config, ownerItem, selfItemUid);
	return (
		<StudioCollectionOption label={label}>
			<span
				className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4"
				data-ui="ProductionLineOptionFlow"
			>
				<span className="flex min-w-0 flex-wrap items-center gap-2">
					<SelectorReferences
						selectors={inputs}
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
					<SelectorReferences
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
