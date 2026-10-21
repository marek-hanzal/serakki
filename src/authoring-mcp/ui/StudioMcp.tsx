import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioMcp as StudioMcpCapability } from "~/authoring-mcp/service/StudioMcp";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { Tooltip } from "~/ui/ui/Tooltip";
import { useTranslator } from "~/translation/ui/useTranslator";

import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { sectionLinkClassName } from "~/ui/constant/sectionLinkClassName";
import { StudioMcpSections } from "./StudioMcpSections";
import { StudioMcpServer } from "./StudioMcpServer";
import { StudioMcpStatus } from "./StudioMcpStatus";
import { useStudioMcpOverviewController } from "./useStudioMcpOverviewController";
import { useStudioMcpControlsController } from "./useStudioMcpControlsController";

const StudioMcpContent = ({ section }: { readonly section: StudioMcpSections.Id }) => {
	const studioEntry = useStudioEntry();

	const translator = useTranslator();
	const overviewController = useStudioMcpOverviewController();
	const controls = useStudioMcpControlsController({
		section,
		startLocalFn: overviewController.startLocalFn,
		stopLocalFn: overviewController.stopLocalFn,
	});
	const overview = overviewController.overview;
	const error = overviewController.commandError;
	return (
		<section
			className="h-full min-h-0"
			data-ui="StudioMcp"
		>
			<StudioSectionPage
				header={
					<StudioSectionNavigation
						leading={
							<StudioHistoryBackButton
								from={studioEntry}
								params={{
									projectId: controls.projectId,
								}}
								to="./items/list"
							/>
						}
						title={<h1 className="text-xl font-semibold">MCP</h1>}
					/>
				}
				secondaryNavigation={
					<StudioSectionBar
						help={
							<StudioPageHelp
								content={<Mx label="Studio MCP help" />}
								title={<Tx label="Studio MCP" />}
							/>
						}
					>
						{StudioMcpSections.map((candidate) => (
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
					</StudioSectionBar>
				}
			>
				<div className="mx-auto grid max-w-5xl gap-6">
					{error === undefined ? null : (
						<StudioMcpStatus
							message={error}
							tone="danger"
						/>
					)}
					{overview === undefined ? (
						<StudioMcpStatus
							message={translator.textFn("Loading MCP settings\u2026")}
						/>
					) : (
						<StudioMcpServer
							startingLocal={overviewController.startingLocal}
							onStartLocalFn={controls.startLocalFn}
							onStopLocalFn={controls.stopLocalFn}
							overview={overview}
							pending={overviewController.pending}
						/>
					)}
				</div>
			</StudioSectionPage>
		</section>
	);
};

/** Unsupported MCP never mounts its command or subscription surface. */
export const StudioMcp = (props: { readonly section: StudioMcpSections.Id }) =>
	Option.isNone(RendererRuntime.runSync(Effect.serviceOption(StudioMcpCapability))) ? null : (
		<StudioMcpContent {...props} />
	);
