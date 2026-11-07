import { StudioDeleteSection } from "~/authoring-shell/ui/StudioDeleteSection";
import { StudioReferenceRow } from "~/authoring-shell/ui/StudioReferenceRow";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import { Map as MapIcon } from "lucide-react";
import { match, P } from "ts-pattern";
import { useStudioAtmosphereFormController } from "~/atmosphere-authoring/ui/useStudioAtmosphereFormController";
import { readAtmosphereOutcomeReferencesFn } from "~/atmosphere/fn/readAtmosphereOutcomeReferencesFn";
import { readAtmosphereRuleReferencesFn } from "~/atmosphere/fn/readAtmosphereRuleReferencesFn";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { StudioDraftConflictDialog } from "~/authoring-session/ui/StudioDraftConflictDialog";
import { StudioFormError } from "~/authoring-session/ui/StudioFormError";

export const StudioAtmosphereDelete = ({
	atmosphere,
}: {
	readonly atmosphere: AtmosphereSchema.Type;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const navigation = useStudioShellNavigation();
	const controller = useStudioAtmosphereFormController({
		atmosphereUid: atmosphere.uid,
		atmosphere,
		section: "delete",
	});
	const { lighting } = controller;
	const blockers = project.config.spaces.filter(
		({ atmosphereUid }) => atmosphereUid === controller.atmosphereUid,
	);
	const outcomeBlockers = readAtmosphereOutcomeReferencesFn(
		project.config,
		controller.atmosphereUid,
	);
	const ruleBlockers = readAtmosphereRuleReferencesFn(project.config, controller.atmosphereUid);
	const blockedCount = blockers.length + outcomeBlockers.length + ruleBlockers.length;
	const disabled = controller.pending || controller.missing || !navigation.enabled;
	return (
		<>
			<StudioDraftConflictDialog confirmation={controller.confirmation} />
			<StudioFormError error={controller.error} />
			<StudioDeleteSection
				dataUi="AtmosphereDeleteSection"
				stateDataUi="AtmosphereDeleteState"
				entity="atmosphere"
				blockedCount={blockedCount}
				description={
					blockedCount === 0
						? "This Atmosphere will be permanently removed from your project."
						: undefined
				}
				confirmation={{
					actionName: `delete atmosphere ${controller.atmosphereUid}`,
					name: atmosphere.title || controller.atmosphereUid,
					disabled,
					pending: controller.pending,
					onConfirmFn: () => void controller.deleteFn(),
				}}
			>
				{blockedCount === 0 ? undefined : (
					<>
						{blockers.map((space) => (
							<StudioReferenceRow
								key={space.uid}
								dataUi="AtmosphereDeleteBlocker"
								title={space.title}
								detail="Assigned Atmosphere"
								leading={<MapIcon className="size-5 text-accent" />}
								link={{
									"data-action": `edit space atmosphere ${space.uid}`,
									from: studioEntry,
									to: "./spaces/$spaceUid/form/$sectionId",
									params: {
										projectId: project.projectId,
										spaceUid: space.uid,
										sectionId: "atmosphere",
									},
								}}
							/>
						))}
						{outcomeBlockers.map((reference) => (
							<StudioReferenceRow
								key={JSON.stringify([
									reference.ownerKind,
									reference.ownerUid,
									reference.path,
									reference.setIndex,
									reference.rollIndex,
									reference.outcomeIndex,
								])}
								dataUi="AtmosphereOutcomeDeleteBlocker"
								title={`${reference.ownerTitle} · ${
									reference.lineTitle ??
									match(reference.path.slice(-2))
										.with(
											[
												"reactions",
												P.number,
											],
											() => "Reactions",
										)
										.with(
											[
												"interval",
												P.number,
											],
											() => "Interval",
										)
										.with(
											[
												P._,
												"dragged",
											],
											() => "Dragged Outputs",
										)
										.with(
											[
												P._,
												"receiver",
											],
											() => "Target Outputs",
										)
										.otherwise(() => "Outcomes")
								}`}
								detail={
									<>
										{reference.setIndex === undefined ? null : (
											<>Set {reference.setIndex + 1} · </>
										)}
										{reference.rollIndex === undefined ? null : (
											<>Roll {reference.rollIndex + 1} · </>
										)}
										Outcome {reference.outcomeIndex + 1}
									</>
								}
							/>
						))}
						{ruleBlockers.map((reference) => {
							const pointTitle = lighting.frames.find(
								({ uid }) => uid === reference.pointUid,
							)?.title;
							const detail = `${reference.ruleSetTitle} · Rule ${reference.ruleIndex + 1}${pointTitle ? ` · ${pointTitle}` : ""}`;
							const key = `${reference.ownerKind}:${reference.ownerUid}:${reference.conditionUid}:${reference.ruleSetUid ?? ""}:${reference.ruleIndex}`;
							const search = {
								ruleSetUid: reference.ruleSetUid,
								conditionUid: reference.conditionUid,
							};
							const item = project.config.itemById.get(reference.ownerUid);
							return match(reference.ownerKind)
								.with("item", () => (
									<StudioReferenceRow
										key={key}
										dataUi="AtmosphereRuleDeleteBlocker"
										title={`${reference.ownerTitle} · Conditions`}
										detail={detail}
										leading={
											item === undefined ? undefined : (
												<StudioItemThumbnail
													materialUid={item.artwork.materialUid}
													size="sm"
												/>
											)
										}
										link={{
											"data-action": `edit item condition ${reference.ownerUid} ${reference.conditionUid}`,
											from: studioEntry,
											to: "./items/$itemUid/form/$sectionId",
											params: {
												projectId: project.projectId,
												itemUid: reference.ownerUid,
												sectionId: "conditions",
											},
											search,
										}}
									/>
								))
								.with("space", () => (
									<StudioReferenceRow
										key={key}
										dataUi="AtmosphereRuleDeleteBlocker"
										title={`${reference.ownerTitle} · Conditions`}
										detail={detail}
										leading={<MapIcon className="size-5 text-accent" />}
										link={{
											"data-action": `edit space condition ${reference.ownerUid} ${reference.conditionUid}`,
											from: studioEntry,
											to: "./spaces/$spaceUid/form/$sectionId",
											params: {
												projectId: project.projectId,
												spaceUid: reference.ownerUid,
												sectionId: "conditions",
											},
											search,
										}}
									/>
								))
								.exhaustive();
						})}
					</>
				)}
			</StudioDeleteSection>
		</>
	);
};
