import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { match, P } from "ts-pattern";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { EditorItemThumbnail } from "~/authoring-form/ui/EditorItemThumbnail";
import type { GraphNode } from "~/graph/type/GraphNode";
import { useTranslator } from "~/translation/ui/useTranslator";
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

	const project = useEditorProject();
	const translator = useTranslator();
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
	if (item !== undefined)
		return (
			<ButtonLink
				data-action={`open item ${item.uid}`}
				from={studioEntry}
				className={className}
				to="./editor/items/$itemUid/detail/$sectionId"
				params={{
					projectId: project.projectId,
					itemUid: item.uid,
					sectionId: "identity",
				}}
				search={{}}
			>
				<EditorItemThumbnail
					resourceUids={item.artwork.default}
					size="input"
				/>
				<span className="break-words">{item.title}</span>
			</ButtonLink>
		);
	if (template !== undefined)
		return (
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
					{translator.textFn(
						inventoryTemplateUid === undefined ? "Template" : "Inventory",
					)}{" "}
					· {template.title}
				</span>
			</ButtonLink>
		);
	if (inventoryTemplateUid !== undefined)
		return (
			<span className="break-words text-sm">
				{translator.textFn("Inventory")} · {inventoryTemplateUid} ·{" "}
				{translator.textFn("Missing reference")}
			</span>
		);
	if (id === "space:previous")
		return <span className="break-words text-sm">{translator.textFn("Previous Space")}</span>;
	const space = id.startsWith("space:") ? Number(id.slice(6)) : undefined;
	if (
		id === "start" ||
		(space !== undefined &&
			(project.config.start.currentSpace === space ||
				project.config.start.spaces.some((entry) => entry.space === space)))
	)
		return (
			<ButtonLink
				data-action={id === "start" ? "open starting configuration" : `open space ${space}`}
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
				{id === "start"
					? translator.textFn("Starting configuration")
					: `${translator.textFn("Space")} ${space}`}
			</ButtonLink>
		);
	return (
		<span
			className="break-words text-sm"
			title={id}
		>
			{match({
				space,
				id,
			})
				.with(
					{
						space: P.nonNullable,
					},
					() => `${translator.textFn("Space")} ${id.slice(6)}`,
				)
				.with(
					{
						id: "start",
					},
					() => translator.textFn("Starting configuration"),
				)
				.otherwise(() => node?.title ?? id)}
			{node?.missing || id.startsWith("item:") || id.startsWith("template:")
				? ` · ${translator.textFn("Missing reference")}`
				: ""}
		</span>
	);
};
