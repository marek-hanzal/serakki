// long-file: 282 lines; one graph identity resolver: every node kind maps to its single Studio destination link or missing-reference text.
import type { z } from "zod";
import { MaterialDetailReference } from "~studio/material-authoring/ui/MaterialDetailReference";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { match, P } from "ts-pattern";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import type { GraphNode } from "~studio/graph/type/GraphNode";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";

/** Composite graph identities stay opaque; links admit only their canonical numeric UID component. */
const readUidFn = (id: string, prefix: string): number | undefined => {
	if (!id.startsWith(prefix)) return undefined;
	const parsed = IdKeySchema.safeParse(id.slice(prefix.length));
	return parsed.success ? parsed.data : undefined;
};

const groupsFn = ({ root }: z.infer<typeof ConditionSchema>) =>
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
	const itemUid = readUidFn(id, "item:");
	const item = itemUid === undefined ? undefined : project.config.itemById.get(itemUid);
	const inventorySpaceUid = readUidFn(id, "destination:inventory:");
	const spaceUid = inventorySpaceUid ?? readUidFn(id, "space:");
	const space =
		spaceUid === undefined
			? undefined
			: project.config.spaces?.find((entry) => entry.uid === spaceUid);
	const materialUid = readUidFn(id, "material:");
	if (materialUid !== undefined) return <MaterialDetailReference materialUid={materialUid} />;
	const className =
		"min-h-0 min-w-0 justify-start gap-2 border-0 bg-transparent p-0 text-left text-sm shadow-none hover:bg-transparent hover:text-accent";
	const playlistUid = readUidFn(id, "playlist:");
	const atmosphereUid = readUidFn(id, "atmosphere:");
	const atmosphere = project.config.atmospheres.find((entry) => entry.uid === atmosphereUid);

	if (id.startsWith("counter:")) {
		const uid = readUidFn(id, "counter:");
		const counter = project.config.counters.find((entry) => entry.uid === uid);
		return counter === undefined ? (
			<span className="break-words text-sm">{node?.title ?? id} · Missing reference</span>
		) : (
			<ButtonLink
				data-action={`open counter ${uid}`}
				from={studioEntry}
				className={className}
				to="./counters/$counterUid/detail"
				params={{
					projectId: project.projectId,
					counterUid: counter.uid,
				}}
			>
				{counter.title}
			</ButtonLink>
		);
	}
	const logic = match(node)
		.with(
			{
				kind: P.union("ruleset", "condition"),
				ownerItemUid: P.number,
				localUid: P.number,
			},
			(node) => {
				const owner = project.config.itemById.get(node.ownerItemUid);
				const entries = match(node.kind)
					.with("ruleset", () => owner?.conditions.flatMap(groupsFn))
					.with("condition", () => owner?.conditions)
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
				playlistUid: P.number,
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
				inventorySpaceUid: P.number,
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
