import { Pencil, ShieldAlert, ShieldCheck, Sparkles, Workflow } from "lucide-react";

import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioCatalogDeleteController } from "~/authoring-session/ui/useStudioCatalogDeleteController";
import { StudioFormError } from "~/authoring-session/ui/StudioFormError";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { useStudioEditShortcut } from "~/authoring-shell/ui/useStudioEditShortcut";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { InfluenceHelp } from "~/influence/ui/InfluenceHelp";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { DangerButton } from "~/ui/ui/DangerButton";
import { Status } from "~/ui/ui/Status";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { sectionLinkClassName } from "~/ui/constant/sectionLinkClassName";
import { readInfluenceUsesFn } from "~/influence/fn/readInfluenceUsesFn";
import { LineEditLink } from "~/production-authoring/ui/LineEditLink";
import { readInfluenceChangeLabelFn } from "~/influence/fn/readInfluenceChangeLabelFn";

const DeleteSection = ({ influence }: { readonly influence: InfluenceSchema.Type }) => {
	const project = useStudioProject();
	const consumers = readInfluenceUsesFn(influence.uid, project.config);
	const controller = useStudioCatalogDeleteController({
		catalog: "influences",
		uid: influence.uid,
		canDelete: consumers.length === 0,
	});
	return (
		<div className="grid gap-4">
			<StudioFormError error={controller.error} />
			<StudioFormCard>
				<StudioFormSection title="Delete Influence">
					<Status
						icon={consumers.length > 0 ? ShieldAlert : ShieldCheck}
						size="large"
						variant="flat"
						title={
							consumers.length > 0
								? "This Influence is used"
								: "This Influence can be deleted"
						}
						description={
							consumers.length > 0
								? "Remove its references from these Production bindings first."
								: "This Influence will be permanently removed from the project."
						}
						action={
							consumers.length > 0 ? undefined : (
								<DangerButton
									data-action={`delete influence ${influence.uid}`}
									disabled={controller.pending}
									onClick={() => void controller.deleteFn()}
								>
									Delete
								</DangerButton>
							)
						}
					/>
					{consumers.map(({ item, production }) => (
						<div
							key={production.uid}
							className="ak-list-row flex items-center gap-3 p-4"
						>
							<Workflow className="size-5 shrink-0 text-accent" />
							<LineEditLink
								itemUid={item.uid}
								lineUid={production.lineUid}
								productionUid={production.uid}
								sectionId="production"
							>
								{item.title} ·{" "}
								{item.lines.find(({ uid }) => uid === production.lineUid)?.title ??
									"Line not found."}
							</LineEditLink>
						</div>
					))}
				</StudioFormSection>
			</StudioFormCard>
		</div>
	);
};
/** Saved Logic is read-only; only Edit acquires an authoring draft. */
export const InfluenceView = ({
	influenceUid,
	section,
}: {
	readonly influenceUid: string;
	readonly section: "detail" | "delete";
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const editRef = useStudioEditShortcut();
	const influence = project.config.influences.find((entry) => entry.uid === influenceUid);
	const back = (
		<StudioHistoryBackButton
			from={studioEntry}
			to="./influences"
			params={{
				projectId: project.projectId,
			}}
		/>
	);
	if (influence === undefined)
		return (
			<StudioSectionPage header={back}>
				<Status
					icon={Sparkles}
					title="Influence not found."
				/>
			</StudioSectionPage>
		);
	const params = {
		projectId: project.projectId,
		influenceUid,
	};
	return (
		<StudioSectionPage
			contentClassName="mx-auto w-3/4"
			header={
				<StudioSectionNavigation
					leading={back}
					title={<h1 className="truncate text-xl font-semibold">{influence.title}</h1>}
					action={
						<PrimaryButtonLink
							data-action="edit influence"
							ref={editRef}
							from={studioEntry}
							to="./influences/$influenceUid/form"
							params={params}
							className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
						>
							<Pencil className="size-4" />
							Edit
						</PrimaryButtonLink>
					}
				/>
			}
			secondaryNavigation={
				<StudioSectionBar
					help={
						<StudioPageHelp
							{...InfluenceHelp[section === "delete" ? "delete" : "general"]}
						/>
					}
				>
					<LinkButtonLink
						data-action="open influence detail"
						from={studioEntry}
						to="./influences/$influenceUid/detail"
						params={params}
						activeOptions={{
							exact: true,
						}}
						activeProps={{
							"data-ui-selected": true,
						}}
						inactiveProps={{
							"data-ui-selected": false,
						}}
						className={sectionLinkClassName}
					>
						Detail
					</LinkButtonLink>
					<LinkButtonLink
						data-action="open influence delete"
						from={studioEntry}
						to="./influences/$influenceUid/detail/delete"
						params={params}
						activeProps={{
							"data-ui-selected": true,
						}}
						inactiveProps={{
							"data-ui-selected": false,
						}}
						className={sectionLinkClassName}
					>
						Delete
					</LinkButtonLink>
				</StudioSectionBar>
			}
		>
			<div
				className="grid gap-6"
				data-ui="InfluenceView"
			>
				{section === "delete" ? (
					<DeleteSection influence={influence} />
				) : (
					<>
						<FactList>
							<Fact
								label="UID"
								value={influence.uid}
								mono
							/>
							<Fact
								label="Change"
								value={readInfluenceChangeLabelFn(influence.modifier)}
							/>
							<Fact
								label="Condition"
								value={
									<ButtonLink
										data-action={`open condition ${influence.conditionUid}`}
										from={studioEntry}
										to="./conditions/$conditionUid/detail"
										params={{
											projectId: project.projectId,
											conditionUid: influence.conditionUid,
										}}
									>
										{project.config.conditions.find(
											({ uid }) => uid === influence.conditionUid,
										)?.title ?? influence.conditionUid}
									</ButtonLink>
								}
							/>
						</FactList>
					</>
				)}
			</div>
		</StudioSectionPage>
	);
};
