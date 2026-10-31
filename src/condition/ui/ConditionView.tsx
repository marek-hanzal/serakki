import { Pencil, ShieldAlert, ShieldCheck, GitBranch, Workflow } from "lucide-react";
import { match } from "ts-pattern";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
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
import { ConditionHelp } from "~/condition/ui/ConditionHelp";
import { RuleSummary } from "~/rule/ui/RuleSummary";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { DangerButton } from "~/ui/ui/DangerButton";
import { Status } from "~/ui/ui/Status";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { sectionLinkClassName } from "~/ui/constant/sectionLinkClassName";
import { readConditionUsesFn } from "~/condition/fn/readConditionUsesFn";
import { LineEditLink } from "~/production-authoring/ui/LineEditLink";

const DeleteSection = ({ condition }: { readonly condition: ConditionSchema.Type }) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const consumers = readConditionUsesFn(condition.uid, project.config);
	const controller = useStudioCatalogDeleteController({
		catalog: "conditions",
		uid: condition.uid,
		canDelete: consumers.length === 0,
	});
	return (
		<div className="grid gap-4">
			<StudioFormError error={controller.error} />
			<StudioFormCard>
				<StudioFormSection title="Delete Condition">
					<Status
						icon={consumers.length > 0 ? ShieldAlert : ShieldCheck}
						size="large"
						variant="flat"
						title={
							consumers.length > 0
								? "This Condition is used"
								: "This Condition can be deleted"
						}
						description={
							consumers.length > 0
								? "Remove its references from these Lines, Production bindings, Outcomes or Influences first."
								: "This Condition will be permanently removed from the project."
						}
						action={
							consumers.length > 0 ? undefined : (
								<DangerButton
									data-action={`delete condition ${condition.uid}`}
									disabled={controller.pending}
									onClick={() => void controller.deleteFn()}
								>
									Delete
								</DangerButton>
							)
						}
					/>
					{consumers.map((consumer) =>
						match(consumer)
							.with(
								{
									type: "line",
								},
								({ item, line, fields }) => (
									<div
										key={`line:${line.uid}`}
										className="ak-list-row flex items-center gap-3 p-4"
									>
										<Workflow className="size-5 shrink-0 text-accent" />
										<div className="grid min-w-0 gap-1">
											<LineEditLink
												itemUid={item.uid}
												lineUid={line.uid}
												sectionId="lines"
											>
												{item.title} · {line.title}
											</LineEditLink>
											<span className="text-sm text-muted">
												{fields
													.map(
														(field) =>
															field[0].toUpperCase() + field.slice(1),
													)
													.join(", ")}
											</span>
										</div>
									</div>
								),
							)
							.with(
								{
									type: "production",
								},
								({ item, production, fields }) => (
									<div
										key={`production:${production.uid}`}
										className="ak-list-row flex items-center gap-3 p-4"
									>
										<Workflow className="size-5 shrink-0 text-accent" />
										<div className="grid min-w-0 gap-1">
											<LineEditLink
												itemUid={item.uid}
												lineUid={production.lineUid}
												productionUid={production.uid}
												sectionId="production"
											>
												{item.title} ·{" "}
												{item.lines.find(
													({ uid }) => uid === production.lineUid,
												)?.title ?? "Line not found."}
											</LineEditLink>
											<span className="text-sm text-muted">
												{fields
													.map(
														(field) =>
															field[0].toUpperCase() + field.slice(1),
													)
													.join(", ")}
											</span>
										</div>
									</div>
								),
							)
							.with(
								{
									type: "outcome",
								},
								({ item, owner, occurrences }) => {
									const { identity, link } = match(owner)
										.with(
											{
												type: "line",
											},
											({ line }) => ({
												identity: line.uid,
												link: (
													<LineEditLink
														itemUid={item.uid}
														lineUid={line.uid}
														sectionId="lines"
													>
														{item.title} · {line.title}
													</LineEditLink>
												),
											}),
										)
										.with(
											{
												type: "merge",
											},
											({ mergeIndex }) => ({
												identity: mergeIndex,
												link: (
													<ButtonLink
														data-action={`edit item ${item.uid} merge ${mergeIndex + 1}`}
														from={studioEntry}
														to="./items/$itemUid/form/$sectionId"
														params={{
															projectId: project.projectId,
															itemUid: item.uid,
															sectionId: "merges",
														}}
														search={{
															merge: mergeIndex,
														}}
														className="min-h-0 w-fit justify-start border-0 p-0 text-left hover:text-accent"
													>
														{item.title} · Merge {mergeIndex + 1}
													</ButtonLink>
												),
											}),
										)
										.exhaustive();
									return (
										<div
											key={JSON.stringify([
												"outcome",
												item.uid,
												owner.type,
												identity,
											])}
											className="ak-list-row flex items-center gap-3 p-4"
										>
											<Workflow className="size-5 shrink-0 text-accent" />
											<div className="grid min-w-0 gap-1">
												{link}
												<span className="text-sm text-muted">
													Outcomes · {occurrences.length}{" "}
													{occurrences.length === 1
														? "reference"
														: "references"}
												</span>
											</div>
										</div>
									);
								},
							)
							.with(
								{
									type: "influence",
								},
								({ influence }) => (
									<ButtonLink
										key={`influence:${influence.uid}`}
										data-action={`open influence ${influence.uid}`}
										from={studioEntry}
										to="./influences/$influenceUid/detail"
										params={{
											projectId: project.projectId,
											influenceUid: influence.uid,
										}}
										className="ak-list-row ak-list-row-interactive flex justify-start gap-3 p-4"
									>
										<GitBranch className="size-5 text-accent" />
										{influence.title}
									</ButtonLink>
								),
							)
							.exhaustive(),
					)}
				</StudioFormSection>
			</StudioFormCard>
		</div>
	);
};
/** Saved Logic is read-only; only Edit acquires an authoring draft. */
export const ConditionView = ({
	conditionUid,
	section,
}: {
	readonly conditionUid: string;
	readonly section: "detail" | "delete";
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const editRef = useStudioEditShortcut();
	const condition = project.config.conditions.find((entry) => entry.uid === conditionUid);
	const back = (
		<StudioHistoryBackButton
			from={studioEntry}
			to="./conditions"
			params={{
				projectId: project.projectId,
			}}
		/>
	);
	if (condition === undefined)
		return (
			<StudioSectionPage header={back}>
				<Status
					icon={GitBranch}
					title="Condition not found."
				/>
			</StudioSectionPage>
		);
	const params = {
		projectId: project.projectId,
		conditionUid,
	};
	return (
		<StudioSectionPage
			contentClassName="mx-auto w-3/4"
			header={
				<StudioSectionNavigation
					leading={back}
					title={<h1 className="truncate text-xl font-semibold">{condition.title}</h1>}
					action={
						<PrimaryButtonLink
							data-action="edit condition"
							ref={editRef}
							from={studioEntry}
							to="./conditions/$conditionUid/form"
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
							{...ConditionHelp[section === "delete" ? "delete" : "alternatives"]}
						/>
					}
				>
					<LinkButtonLink
						data-action="open condition detail"
						from={studioEntry}
						to="./conditions/$conditionUid/detail"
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
						data-action="open condition delete"
						from={studioEntry}
						to="./conditions/$conditionUid/detail/delete"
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
				data-ui="ConditionView"
			>
				{section === "delete" ? (
					<DeleteSection condition={condition} />
				) : (
					<>
						<FactList>
							<Fact
								label="UID"
								value={condition.uid}
								mono
							/>
							<Fact
								label="Alternatives"
								value={condition.ruleSets.length}
							/>
						</FactList>
						<StudioFormSectionDivider title="Requirements" />
						<RuleSummary
							condition={condition}
							wrap
						/>
					</>
				)}
			</div>
		</StudioSectionPage>
	);
};
