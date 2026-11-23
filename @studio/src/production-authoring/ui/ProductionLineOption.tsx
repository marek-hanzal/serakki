import { ArrowRight, Asterisk, Tags } from "lucide-react";
import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { useStudioItemOptionLabel } from "~studio/authoring-form/ui/useStudioItemOptionLabel";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { readOutcomePresentationFn } from "~studio/outcome/fn/readOutcomePresentationFn";
import { readOutcomeRollsFn } from "~studio/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~studio/outcome/fn/readOutcomeSetsFn";
import { OutcomeChips } from "~studio/outcome/ui/OutcomeChips";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { StudioCollectionOption } from "~studio/studio-control/ui/StudioCollectionOption";

/** Only an exact Item selector has an artwork; broad selections remain compact labels. */
const SelectorReferences = ({
	selectors,
}: {
	readonly selectors: readonly SelectorSchema.Type[];
}) => {
	const project = useStudioProject();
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
	if (references.size === 0) return <span className="text-xs text-subtle">(No inputs)</span>;
	return [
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
						materialUid={project.config.itemById.get(itemUid)?.artwork.materialUid ?? 0}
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
							{project.config.groups.find(({ uid }) => uid === groupUid)?.title ??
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
	);
};

/** Identifies a Line by its input references followed by the chips of every Outcome it can apply. */
export const ProductionLineOption = ({
	line,
	label,
	ownerItem,
}: {
	readonly line: ProductionDraft.Line;
	readonly ownerItem: Pick<ItemSchema.Type, "uid" | "conditions">;
	readonly label: string;
}) => {
	const project = useStudioProject();
	const readItemLabelFn = useStudioItemOptionLabel();
	const entries = readOutcomeSetsFn(line.outcome)
		.flatMap((set) => readOutcomeRollsFn(set).flatMap(({ outcome }) => outcome))
		.map((outcome) =>
			readOutcomePresentationFn({
				outcome,
				ownerItem,
				config: project.config,
				readItemLabelFn,
			}),
		);
	return (
		<StudioCollectionOption label={label}>
			<span
				className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4"
				data-ui="ProductionLineOptionFlow"
			>
				<span className="flex min-w-0 flex-wrap items-center gap-2">
					<SelectorReferences selectors={line.input.map(({ query }) => query.selector)} />
				</span>
				<ArrowRight className="size-4 shrink-0 text-subtle" />
				<span className="flex min-w-0 flex-wrap items-center justify-end gap-2">
					{entries.length === 0 ? (
						<span className="text-xs text-subtle">(No outcomes)</span>
					) : (
						<OutcomeChips
							entries={entries}
							items={project.config.itemById}
						/>
					)}
				</span>
			</span>
		</StudioCollectionOption>
	);
};
