import { Pencil, ShieldAlert, ShieldCheck, ListChecks } from "lucide-react";

import type { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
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
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { RuleSetHelp } from "~/ruleset/ui/RuleSetHelp";
import { RuleSummary } from "~/rule/ui/RuleSummary";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { DangerButton } from "~/ui/ui/DangerButton";
import { Status } from "~/ui/ui/Status";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { sectionLinkClassName } from "~/ui/constant/sectionLinkClassName";

const DeleteSection = ({ ruleSet }: { readonly ruleSet: RuleSetSchema.Type }) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const consumers = project.config.conditions.filter((condition) =>
		condition.ruleSets.some((reference) => reference.ruleSetUid === ruleSet.uid),
	);
	const controller = useStudioCatalogDeleteController({
		catalog: "ruleSets",
		uid: ruleSet.uid,
		canDelete: consumers.length === 0,
	});
	return (
		<div className="grid gap-4">
			<StudioFormError error={controller.error} />
			<StudioFormCard>
				<StudioFormSection title="Delete RuleSet">
					<Status
						icon={consumers.length > 0 ? ShieldAlert : ShieldCheck}
						size="large"
						variant="flat"
						title={
							consumers.length > 0
								? "This RuleSet is used by Conditions"
								: "This RuleSet can be deleted"
						}
						description={
							consumers.length > 0
								? "Remove its references from these Conditions first."
								: "This RuleSet and its Rules will be permanently removed from the project."
						}
						action={
							consumers.length > 0 ? undefined : (
								<DangerButton
									data-action={`delete ruleset ${ruleSet.uid}`}
									disabled={controller.pending}
									onClick={() => void controller.deleteFn()}
								>
									Delete
								</DangerButton>
							)
						}
					/>
					{consumers.map((condition) => (
						<ButtonLink
							key={condition.uid}
							data-action={`open condition ${condition.uid}`}
							from={studioEntry}
							to="./conditions/$conditionUid/detail"
							params={{
								projectId: project.projectId,
								conditionUid: condition.uid,
							}}
							className="ak-list-row ak-list-row-interactive flex justify-start gap-3 p-4"
						>
							<ListChecks className="size-5 text-accent" />
							{condition.title}
						</ButtonLink>
					))}
				</StudioFormSection>
			</StudioFormCard>
		</div>
	);
};
/** Saved Logic is read-only; only Edit acquires an authoring draft. */
export const RuleSetView = ({
	ruleSetUid,
	section,
}: {
	readonly ruleSetUid: string;
	readonly section: "detail" | "delete";
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const editRef = useStudioEditShortcut();
	const ruleSet = project.config.ruleSets.find((entry) => entry.uid === ruleSetUid);
	const back = (
		<StudioHistoryBackButton
			from={studioEntry}
			to="./rulesets"
			params={{
				projectId: project.projectId,
			}}
		/>
	);
	if (ruleSet === undefined)
		return (
			<StudioSectionPage header={back}>
				<Status
					icon={ListChecks}
					title="RuleSet not found."
				/>
			</StudioSectionPage>
		);
	const params = {
		projectId: project.projectId,
		ruleSetUid,
	};
	return (
		<StudioSectionPage
			contentClassName="mx-auto w-3/4"
			header={
				<StudioSectionNavigation
					leading={back}
					title={<h1 className="truncate text-xl font-semibold">{ruleSet.title}</h1>}
					action={
						<PrimaryButtonLink
							data-action="edit ruleset"
							ref={editRef}
							from={studioEntry}
							to="./rulesets/$ruleSetUid/form"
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
							{...RuleSetHelp[section === "delete" ? "delete" : "rules"]}
						/>
					}
				>
					<LinkButtonLink
						data-action="open ruleset detail"
						from={studioEntry}
						to="./rulesets/$ruleSetUid/detail"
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
						data-action="open ruleset delete"
						from={studioEntry}
						to="./rulesets/$ruleSetUid/detail/delete"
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
				data-ui="RuleSetView"
			>
				{section === "delete" ? (
					<DeleteSection ruleSet={ruleSet} />
				) : (
					<>
						<FactList>
							<Fact
								label="UID"
								value={ruleSet.uid}
								mono
							/>
							<Fact
								label="Rules"
								value={ruleSet.rules.length}
							/>
						</FactList>
						<StudioFormSectionDivider title="Requirements" />
						<RuleSummary
							ruleSet={ruleSet}
							wrap
						/>
					</>
				)}
			</div>
		</StudioSectionPage>
	);
};
