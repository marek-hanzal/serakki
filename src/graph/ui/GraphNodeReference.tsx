import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { match, P } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import type { GraphNode } from "~/graph/type/GraphNode";
import { ButtonLink } from "~/ui/ui/ButtonLink";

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
	const inventoryTemplateUid = id.startsWith("space:inventory:") ? id.slice(16) : undefined;
	const templateUid =
		inventoryTemplateUid ?? (id.startsWith("template:") ? id.slice(9) : undefined);
	const template =
		templateUid === undefined
			? undefined
			: project.config.templates?.find((entry) => entry.uid === templateUid);
	const className =
		"min-h-0 min-w-0 justify-start gap-2 border-0 bg-transparent p-0 text-left text-sm shadow-none hover:bg-transparent hover:text-accent";
	const playlistUid = id.startsWith("playlist:named:")
		? id.slice("playlist:named:".length)
		: undefined;
	const space = id.startsWith("space:") ? Number(id.slice(6)) : undefined;
	const atmosphereUid = id.startsWith("atmosphere:") ? id.slice("atmosphere:".length) : undefined;
	const atmosphere = project.config.atmospheres.find((entry) => entry.uid === atmosphereUid);
	return match({
		id,
		item,
		template,
		inventoryTemplateUid,
		playlistUid,
		atmosphere,
		space,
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
						resourceUids={item.artwork.default}
						size="input"
					/>
					<span className="break-words">{item.title}</span>
				</ButtonLink>
			),
		)
		.with(
			{
				template: P.nonNullable,
			},
			({ template }) => (
				<ButtonLink
					data-action={`open template ${template.uid}`}
					from={studioEntry}
					className={className}
					to="./templates/$templateUid/detail/$sectionId"
					params={{
						projectId: project.projectId,
						templateUid: template.uid,
						sectionId: "general",
					}}
				>
					<span>
						{inventoryTemplateUid === undefined ? "Template" : "Inventory"} ·{" "}
						{template.title}
					</span>
				</ButtonLink>
			),
		)
		.with(
			{
				inventoryTemplateUid: P.string,
			},
			({ inventoryTemplateUid }) => (
				<span className="break-words text-sm">
					Inventory · {inventoryTemplateUid} · Missing reference
				</span>
			),
		)
		.with(
			{
				id: "space:previous",
			},
			() => <span className="break-words text-sm">Previous Space</span>,
		)
		.when(
			({ id, space }) =>
				id === "start" ||
				(space !== undefined &&
					(project.config.start.currentSpace === space ||
						project.config.start.spaces.some((entry) => entry.space === space))),
			({ id, space }) => (
				<ButtonLink
					data-action={
						id === "start" ? "open starting configuration" : `open space ${space}`
					}
					from={studioEntry}
					className={className}
					to="./project/detail/$sectionId"
					params={{
						projectId: project.projectId,
						sectionId: "board",
					}}
					search={{
						space,
					}}
				>
					{id === "start" ? "Starting configuration" : `Space ${space}`}
				</ButtonLink>
			),
		)
		.otherwise(({ space, id }) => (
			<span
				className="break-words text-sm"
				title={id}
			>
				{space !== undefined ? `Space ${id.slice(6)}` : (node?.title ?? id)}
				{node?.missing || id.startsWith("item:") || id.startsWith("template:")
					? " · Missing reference"
					: ""}
			</span>
		));
};
