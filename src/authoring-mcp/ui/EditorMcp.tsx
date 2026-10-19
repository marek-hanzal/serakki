import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorMcp as EditorMcpCapability } from "~/authoring-mcp/service/EditorMcp";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { Tooltip } from "~/ui/ui/Tooltip";
import { useTranslator } from "~/translation/ui/useTranslator";

import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { EditorPageHelp } from "~/authoring-shell/ui/EditorPageHelp";
import { EditorSectionNavigation } from "~/authoring-shell/ui/EditorSectionNavigation";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { EditorSectionBar } from "~/authoring-shell/ui/EditorSectionBar";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";
import { LinkButtonLink } from "~/ui/ui/LinkButton";
import { sectionLinkClassName } from "~/ui/constant/SectionLinkClassName";
import { EditorMcpSections, type EditorMcpSectionId } from "./EditorMcpSections";
import { EditorMcpServer } from "./EditorMcpServer";
import { EditorMcpStatus } from "./EditorMcpStatus";
import { useEditorMcpOverviewController } from "./useEditorMcpOverviewController";
import { useEditorMcpControlsController } from "./useEditorMcpControlsController";

const EditorMcpContent = ({ section }: { readonly section: EditorMcpSectionId }) => {
	const studioEntry = useStudioEntry();

	const translator = useTranslator();
	const overviewController = useEditorMcpOverviewController();
	const controls = useEditorMcpControlsController({
		section,
		startLocalFn: overviewController.startLocalFn,
		stopLocalFn: overviewController.stopLocalFn,
	});
	const overview = overviewController.overview;
	const error = overviewController.commandError;
	return (
		<section
			className="h-full min-h-0"
			data-ui="EditorMcp"
		>
			<EditorSectionPage
				header={
					<EditorSectionNavigation
						leading={
							<EditorHistoryBackButton
								from={studioEntry}
								params={{
									projectId: controls.projectId,
								}}
								to="./editor/items/list"
							/>
						}
						title={<h1 className="text-xl font-semibold">MCP</h1>}
					/>
				}
				secondaryNavigation={
					<EditorSectionBar
						help={
							<EditorPageHelp
								content={<Mx label="Editor MCP help" />}
								title={<Tx label="Editor MCP" />}
							/>
						}
					>
						{EditorMcpSections.map((candidate) => (
							<Tooltip
								key={candidate.id}
								content={`${translator.textFn(candidate.label)} · ${formatForDisplay(
									{
										key: candidate.shortcut,
									},
								)}`}
								placement="bottom"
							>
								<LinkButtonLink
									data-action={`open mcp ${candidate.id}`}
									from={studioEntry}
									to="./mcp/$sectionId"
									params={{
										projectId: controls.projectId,
										sectionId: candidate.id,
									}}
									activeOptions={{
										exact: true,
									}}
									activeProps={{
										"data-ui-selected": true,
									}}
									className={sectionLinkClassName}
								>
									<ShortcutLabel
										label={translator.textFn(candidate.label)}
										shortcut={candidate.shortcut}
									/>
								</LinkButtonLink>
							</Tooltip>
						))}
					</EditorSectionBar>
				}
			>
				<div className="mx-auto grid max-w-5xl gap-6">
					{error === undefined ? null : (
						<EditorMcpStatus
							message={error}
							tone="danger"
						/>
					)}
					{overview === undefined ? (
						<EditorMcpStatus
							message={translator.textFn("Loading MCP settings\u2026")}
						/>
					) : (
						<EditorMcpServer
							startingLocal={overviewController.startingLocal}
							onStartLocalFn={controls.startLocalFn}
							onStopLocalFn={controls.stopLocalFn}
							overview={overview}
							pending={overviewController.pending}
						/>
					)}
				</div>
			</EditorSectionPage>
		</section>
	);
};

/** Unsupported MCP never mounts its command or subscription surface. */
export const EditorMcp = (props: { readonly section: EditorMcpSectionId }) =>
	Option.isNone(RendererRuntime.runSync(Effect.serviceOption(EditorMcpCapability))) ? null : (
		<EditorMcpContent {...props} />
	);
