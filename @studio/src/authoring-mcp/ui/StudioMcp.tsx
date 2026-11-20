import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { Markdown } from "~/primitive/ui/Markdown";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioMcp as StudioMcpCapability } from "~studio/authoring-mcp/service/StudioMcp";
import { ShortcutLabel } from "~studio/studio-control/ui/ShortcutLabel";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { Tooltip } from "~/primitive/ui/Tooltip";

import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { sectionLinkClassName } from "~/primitive/constant/sectionLinkClassName";
import { StudioMcpSections } from "./StudioMcpSections";
import { StudioMcpServer } from "./StudioMcpServer";
import { StudioMcpStatus } from "./StudioMcpStatus";
import { useStudioMcpOverviewController } from "./useStudioMcpOverviewController";
import { useStudioMcpControlsController } from "./useStudioMcpControlsController";

const StudioMcpContent = ({ section }: { readonly section: StudioMcpSections.Id }) => {
	const studioEntry = useStudioEntry();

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
						title={<StudioSectionTitle section="MCP" />}
					/>
				}
				secondaryNavigation={
					<StudioSectionBar
						help={
							<StudioPageHelp
								content={
									<Markdown>
										{
											"**MCP connects an AI assistant to the project you have open.** The assistant can inspect and edit your game.\n\nClick **Start Local MCP**, then copy the address shown there into your AI tool's MCP connection settings.\n\nThe local connection does not require a sign-in. If your AI tool needs a public address, set up an HTTP tunnel separately and use its address. Serakki does not create the tunnel for you."
										}
									</Markdown>
								}
								title="Studio MCP"
							/>
						}
					>
						{StudioMcpSections.map((candidate) => (
							<Tooltip
								key={candidate.id}
								content={`${candidate.label} · ${formatForDisplay({
									key: candidate.shortcut,
								})}`}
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
										label={candidate.label}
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
						<StudioMcpStatus message="Loading MCP settings…" />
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
