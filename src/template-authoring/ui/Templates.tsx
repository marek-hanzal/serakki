import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { useState } from "react";
import { createClientOnlyFn } from "@tanstack/react-start";
import { useTemplateCommands } from "~/template-authoring/ui/useTemplateCommands";
import { Plus, PanelsTopLeft, PanelTopDashed, SearchX, ArrowRight, Copy } from "lucide-react";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import {
	EditorSectionBar,
	EditorSectionShortcutNavigation,
} from "~/authoring-shell/ui/EditorSectionBar";
import { EditorPageHelp } from "~/authoring-shell/ui/EditorPageHelp";
import { Mx } from "~/translation/ui/Mx";
import { ButtonLink, PrimaryButtonLink } from "~/ui/ui/Button";
import { LinkButton } from "~/ui/ui/LinkButton";
import { SearchInput } from "~/ui/ui/SearchInput";
import { Status } from "~/ui/ui/Status";
import { useTranslator } from "~/translation/ui/useTranslator";
import { readItemTemplateReferencesFn } from "~/game-config-validation/fn/readItemTemplateReferencesFn";
import { match } from "ts-pattern";

const templateFilters = [
	{
		icon: PanelsTopLeft,
		label: "All",
		value: "all",
		shortcut: "a",
	},
	{
		icon: PanelTopDashed,
		label: "Unused",
		value: "unused",
		shortcut: "u",
	},
] as const;

export const Templates = createClientOnlyFn(() => {
	const studioEntry = useStudioEntry();

	const project = useEditorProject();
	const translator = useTranslator();
	const {
		pendingUid: copyPendingUid,
		error: copyError,
		copyFn,
	} = useTemplateCommands({
		project,
	});
	const [query, setQueryFn] = useState("");
	const [filter, setFilterFn] = useState<"all" | "unused">("all");
	const allTemplates = project.config.templates ?? [];
	const usedTemplateUids = new Set(project.config.start.spaces.map((entry) => entry.templateUid));
	for (const item of project.config.itemById.values())
		for (const reference of readItemTemplateReferencesFn(item))
			usedTemplateUids.add(reference.templateUid);
	const templates = allTemplates
		.filter(
			(template) =>
				(filter === "all" || !usedTemplateUids.has(template.uid)) &&
				`${template.title} ${template.uid}`
					.toLocaleLowerCase()
					.includes(query.toLocaleLowerCase()),
		)
		.sort(
			(a, b) =>
				a.title.localeCompare(b.title, undefined, {
					sensitivity: "base",
				}) || a.uid.localeCompare(b.uid),
		);
	const emptyState = match({
		hasTemplates: allTemplates.length > 0,
		unusedOnly: filter === "unused" && query.trim() === "",
	})
		.with(
			{
				hasTemplates: false,
			},
			() => ({
				icon: PanelsTopLeft,
				title: translator.textFn("No templates yet"),
				description: translator.textFn("Create a template to prepare a reusable board."),
				canCreate: true,
			}),
		)
		.with(
			{
				unusedOnly: true,
			},
			() => ({
				icon: SearchX,
				title: translator.textFn("No unused templates"),
				description: translator.textFn("Every template is in use."),
				canCreate: false,
			}),
		)
		.otherwise(() => ({
			icon: SearchX,
			title: translator.textFn("No matching templates"),
			description: translator.textFn("Try a different search."),
			canCreate: false,
		}));
	return (
		<EditorSectionPage
			header={
				<header className="flex min-w-0 flex-wrap items-center gap-2">
					<EditorHistoryBackButton
						from={studioEntry}
						to="./editor/items/list"
						params={{
							projectId: project.projectId,
						}}
					/>
					<SearchInput
						value={query}
						onValueChangeFn={setQueryFn}
						containerClassName="min-w-64 flex-1"
						className="h-10 min-h-10 w-full rounded-lg border border-control-border bg-[var(--ak-editor-background)] px-3 text-sm text-foreground outline-none placeholder:text-muted"
						data-ui="TemplateSearch"
						placeholder={`${translator.textFn("Search templates...")} (${allTemplates.length})`}
					/>
					<PrimaryButtonLink
						data-action="create template"
						from={studioEntry}
						className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
						to="./templates/new/$sectionId"
						params={{
							projectId: project.projectId,
							sectionId: "general",
						}}
					>
						<Plus className="size-4" />
						{translator.textFn("New template")}
					</PrimaryButtonLink>
				</header>
			}
			secondaryNavigation={
				<EditorSectionBar
					help={
						<EditorPageHelp
							title={translator.textFn("Templates")}
							content={<Mx label="Templates help" />}
						/>
					}
				>
					<EditorSectionShortcutNavigation
						dataUi="TemplateFilter"
						onChangeFn={setFilterFn}
						options={templateFilters.map((option) => ({
							...option,
							label: translator.textFn(option.label),
						}))}
						value={filter}
					/>
				</EditorSectionBar>
			}
		>
			<div
				className="mx-auto grid max-w-[90rem] gap-4"
				data-ui="Templates"
			>
				{copyError === undefined ? null : <p className="text-danger">{copyError}</p>}
				{templates.length === 0 ? (
					<Status
						icon={emptyState.icon}
						size="large"
						variant="flat"
						title={emptyState.title}
						description={emptyState.description}
						action={
							emptyState.canCreate ? (
								<PrimaryButtonLink
									data-action="create template"
									from={studioEntry}
									to="./templates/new/$sectionId"
									params={{
										projectId: project.projectId,
										sectionId: "general",
									}}
								>
									<Plus className="mr-2 size-4" />
									{translator.textFn("New template")}
								</PrimaryButtonLink>
							) : undefined
						}
					/>
				) : (
					<ul
						className="ak-list grid gap-2"
						data-ui="TemplateList"
					>
						{templates.map((template) => (
							<li
								key={template.uid}
								className="ak-list-row ak-list-row-interactive relative grid w-full min-h-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 p-4 text-left"
							>
								<PanelsTopLeft className="size-6 text-accent" />
								<span className="grid min-w-0 gap-1">
									<ButtonLink
										data-action={`open template ${template.uid}`}
										from={studioEntry}
										className="min-h-0 w-fit max-w-full justify-start border-0 bg-transparent p-0 text-left shadow-none before:absolute before:inset-0 before:content-[''] hover:bg-transparent"
										to="./templates/$templateUid/detail/$sectionId"
										params={{
											projectId: project.projectId,
											templateUid: template.uid,
											sectionId: "general",
										}}
									>
										<span className="truncate">{template.title}</span>
									</ButtonLink>
									<span className="pointer-events-none relative z-10 flex flex-wrap items-center gap-1.5 text-sm font-normal text-muted">
										<LinkButton
											data-action={`duplicate template ${template.uid}`}
											className="pointer-events-auto inline-flex items-center gap-1 text-sm"
											cursorIntent={
												copyPendingUid === undefined
													? undefined
													: "progress"
											}
											data-ui="TemplateListCopy"
											disabled={copyPendingUid !== undefined}
											onClick={() => void copyFn(template.uid)}
										>
											<Copy className="size-3.5" />
											{translator.textFn("Copy")}
										</LinkButton>
										<span>·</span>
										<span>
											{template.width} × {template.height}
										</span>
										<span>·</span>
										<span>
											{template.board.length} {translator.textFn("Items")}
										</span>
									</span>
								</span>
								<ArrowRight className="size-4 text-muted" />
							</li>
						))}
					</ul>
				)}
			</div>
		</EditorSectionPage>
	);
});
