import { MaterialDetailReference } from "~/material-authoring/ui/MaterialDetailReference";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { match, P } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import type { GraphNode } from "~/graph/type/GraphNode";
import { ButtonLink } from "~/ui/ui/ButtonLink";

const groupsFn = ({ root }: ConditionSchema.Type) =>
	readConditionNodesFn(root).flatMap(({ node }) =>
		node.type === "group"
			? [
					node,
				]
			: [],
	);

/** Navigates canonical entities; missing references and spaces remain visible graph nodes. */
export const GraphNodeReference = ({
	id,
	node,
}: {
	readonly id: string;
	readonly node?: GraphNode;
}) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const item = id.startsWith("item:") ? project.config.itemById.get(id.slice(5)) : undefined;
	const inventorySpaceUid = id.startsWith("destination:inventory:")
		? id.slice("destination:inventory:".length)
		: undefined;
	const spaceUid =
		inventorySpaceUid ?? (id.startsWith("space:") ? id.slice("space:".length) : undefined);
	const space =
		spaceUid === undefined
			? undefined
			: project.config.spaces?.find((entry) => entry.uid === spaceUid);
	if (id.startsWith("material:"))
		return <MaterialDetailReference materialUid={id.slice("material:".length)} />;
	const className =
		"min-h-0 min-w-0 justify-start gap-2 border-0 bg-transparent p-0 text-left text-sm shadow-none hover:bg-transparent hover:text-accent";
	if (node?.ownerSpaceUid !== undefined && node.localUid !== undefined) {
		const owner = project.config.spaces.find((entry) => entry.uid === node.ownerSpaceUid);
		const sectionId = match(node.kind)
			.with("ruleset", () => "conditions" as const)
			.with("condition", () => "conditions" as const)
			.otherwise(() => undefined);
		if (owner !== undefined && sectionId !== undefined)
			return (
				<ButtonLink
					data-action={`open ${node.kind} ${node.localUid}`}
					from={studioEntry}
					className={className}
					to="./spaces/$spaceUid/form/$sectionId"
					params={{
						projectId: project.projectId,
						spaceUid: owner.uid,
						sectionId,
					}}
					search={{
						ruleSetUid: node.kind === "ruleset" ? node.localUid : undefined,
						conditionUid:
							node.kind === "condition"
								? node.localUid
								: owner.conditions.find((condition) =>
										groupsFn(condition).some(
											({ uid }) => uid === node.localUid,
										),
									)?.uid,
					}}
				>
					{node.title}
				</ButtonLink>
			);
	}
	const playlistUid = id.startsWith("playlist:named:")
		? id.slice("playlist:named:".length)
		: undefined;
	const atmosphereUid = id.startsWith("atmosphere:") ? id.slice("atmosphere:".length) : undefined;
	const atmosphere = project.config.atmospheres.find((entry) => entry.uid === atmosphereUid);
	if (
		node?.kind === "influence" &&
		node.ownerItemUid !== undefined &&
		node.influenceConsumer !== undefined
	) {
		const consumer = node.influenceConsumer;
		return (
			<ButtonLink
				data-action={`open influence ${node.localUid}`}
				from={studioEntry}
				className={className}
				to="./items/$itemUid/detail/$sectionId"
				params={{
					projectId: project.projectId,
					itemUid: node.ownerItemUid,
					sectionId: consumer.type === "production" ? "production" : "identity",
				}}
				search={{
					influenceUid: node.localUid,
					productionUid: consumer.type === "production" ? consumer.uid : undefined,
					counterUid: consumer.type === "counter" ? consumer.uid : undefined,
					counterBound: consumer.type === "counter" ? consumer.bound : undefined,
				}}
			>
				{node.title}
			</ButtonLink>
		);
	}

	const logic = match(node)
		.with(
			{
				kind: P.union("ruleset", "condition", "counter"),
				ownerItemUid: P.string,
				localUid: P.string,
			},
			(node) => {
				const owner = project.config.itemById.get(node.ownerItemUid);
				const entries = match(node.kind)
					.with("ruleset", () => owner?.conditions.flatMap(groupsFn))
					.with("condition", () => owner?.conditions)
					.with("counter", () => owner?.counters)
					.exhaustive();
				const entry = entries?.find(({ uid }) => uid === node.localUid);
				return entry === undefined || owner === undefined
					? undefined
					: {
							node,
							owner,
							entry,
						};
			},
		)
		.otherwise(() => undefined);
	if (logic !== undefined) {
		const sectionId = {
			ruleset: "conditions",
			condition: "conditions",
			counter: "identity",
		}[logic.node.kind];
		const search = match(logic.node.kind)
			.with("ruleset", () => ({
				ruleSetUid: logic.entry.uid,
				conditionUid: logic.owner.conditions.find((condition) =>
					groupsFn(condition).some(({ uid }) => uid === logic.entry.uid),
				)?.uid,
			}))
			.with("condition", () => ({
				conditionUid: logic.entry.uid,
			}))
			.with("counter", () => ({
				counterUid: logic.entry.uid,
			}))
			.exhaustive();
		return (
			<ButtonLink
				data-action={`open ${logic.node.kind} ${logic.entry.uid}`}
				from={studioEntry}
				className={className}
				to="./items/$itemUid/detail/$sectionId"
				params={{
					projectId: project.projectId,
					itemUid: logic.owner.uid,
					sectionId,
				}}
				search={search}
			>
				{logic.entry.title}
			</ButtonLink>
		);
	}
	return match({
		id,
		item,
		space,
		inventorySpaceUid,
		playlistUid,
		atmosphere,
	})
		.with(
			{
				atmosphere: P.nonNullable,
			},
			({ atmosphere }) => (
				<ButtonLink
					data-action={`open atmosphere ${atmosphere.uid}`}
					from={studioEntry}
					className={className}
					to="./atmospheres/$atmosphereUid/detail"
					params={{
						projectId: project.projectId,
						atmosphereUid: atmosphere.uid,
					}}
				>
					{atmosphere.title}
				</ButtonLink>
			),
		)
		.with(
			{
				id: "playlist:global",
			},
			() => <span className="break-words text-sm">Global playlist</span>,
		)
		.with(
			{
				playlistUid: P.string,
			},
			({ playlistUid }) => {
				const playlists = project.config.music?.playlists;
				const playlist =
					playlists !== undefined && Object.hasOwn(playlists, playlistUid)
						? playlists[playlistUid]
						: undefined;
				return playlist === undefined ? (
					<span className="break-words text-sm">Playlist not found.</span>
				) : (
					<ButtonLink
						data-action={`open playlist ${playlistUid}`}
						from={studioEntry}
						className={className}
						to="./playlists/$playlistUid/detail"
						params={{
							projectId: project.projectId,
							playlistUid,
						}}
					>
						{playlist.title}
					</ButtonLink>
				);
			},
		)
		.with(
			{
				item: P.nonNullable,
			},
			({ item }) => (
				<ButtonLink
					data-action={`open item ${item.uid}`}
					from={studioEntry}
					className={className}
					to="./items/$itemUid/detail/$sectionId"
					params={{
						projectId: project.projectId,
						itemUid: item.uid,
						sectionId: "identity",
					}}
					search={{}}
				>
					<StudioItemThumbnail
						materialUid={item.artwork.materialUid}
						size="input"
					/>
					<span className="break-words">{item.title}</span>
				</ButtonLink>
			),
		)
		.with(
			{
				space: P.nonNullable,
			},
			({ space }) => (
				<ButtonLink
					data-action={`open space ${space.uid}`}
					from={studioEntry}
					className={className}
					to="./spaces/$spaceUid/detail/$sectionId"
					params={{
						projectId: project.projectId,
						spaceUid: space.uid,
						sectionId: "general",
					}}
				>
					<span>
						{inventorySpaceUid === undefined ? "Space" : "Inventory"} · {space.title}
					</span>
				</ButtonLink>
			),
		)
		.with(
			{
				inventorySpaceUid: P.string,
			},
			({ inventorySpaceUid }) => (
				<span className="break-words text-sm">
					Inventory · {inventorySpaceUid} · Missing reference
				</span>
			),
		)
		.with(
			{
				id: "destination:previous",
			},
			() => <span className="break-words text-sm">Previous Space</span>,
		)
		.with(
			{
				id: "start",
			},
			() => (
				<ButtonLink
					data-action="open starting configuration"
					from={studioEntry}
					className={className}
					to="./project/detail/$sectionId"
					params={{
						projectId: project.projectId,
						sectionId: "board",
					}}
				>
					Starting configuration
				</ButtonLink>
			),
		)
		.otherwise(({ id }) => (
			<span
				className="break-words text-sm"
				title={id}
			>
				{node?.title ?? id}
				{node?.missing || id.startsWith("item:") || id.startsWith("space:")
					? " · Missing reference"
					: ""}
			</span>
		));
};
