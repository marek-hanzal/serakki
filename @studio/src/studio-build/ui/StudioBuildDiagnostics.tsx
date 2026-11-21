// long-file: 255 lines; one build diagnostic list: each printed diagnostic renders with the Studio route of every resolved target.
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { match } from "ts-pattern";
import { readGameDiagnosticPresentationFn } from "~studio/game-config-diagnostic/fn/readGameDiagnosticPresentationFn";
import type { GameDiagnosticSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticSchema";
import { readStudioGameDiagnosticTargetsFn } from "~studio/studio-build/fn/readStudioGameDiagnosticTargetsFn";
import type { StudioDiagnosticTarget } from "~studio/studio-build/type/StudioDiagnosticTarget";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

interface StudioGameDiagnosticPresentation {
	readonly code: GameDiagnosticSchema.Type["code"];
	readonly severity: GameDiagnosticSchema.Type["severity"];
	readonly title: string;
	readonly detail: string;
	readonly context?: string;
	readonly location?: string;
	readonly targets: ReadonlyArray<StudioDiagnosticTarget>;
}

const printStudioGameDiagnosticFn = (
	diagnostic: GameDiagnosticSchema.Type,
	project: Pick<ProjectPayloadSchema.Type, "config" | "resources">,
): StudioGameDiagnosticPresentation => {
	const presentation = readGameDiagnosticPresentationFn(diagnostic);
	const targets = readStudioGameDiagnosticTargetsFn(diagnostic, project);
	const location = [
		diagnostic.source,
		diagnostic.path.length === 0 ? undefined : diagnostic.path.join("."),
	]
		.filter((value) => value !== undefined)
		.join(":");

	return {
		code: diagnostic.code,
		severity: diagnostic.severity,
		...presentation,
		location: location.length === 0 ? undefined : location,
		targets,
	};
};

const StudioDiagnosticLink = ({
	projectId,
	target,
}: {
	readonly projectId: string;
	readonly target: StudioDiagnosticTarget;
}) => {
	return match(target)
		.with(
			{
				kind: "item",
			},
			(target) => {
				return (
					<ButtonLink
						data-action={`edit item ${target.itemUid} ${target.sectionId}`}
						className="mt-3 w-fit shadow-none"
						to="/studio/$projectId/items/$itemUid/form/$sectionId"
						params={{
							projectId,
							itemUid: target.itemUid,
							sectionId: target.sectionId,
						}}
					>
						Open {target.label}
					</ButtonLink>
				);
			},
		)
		.with(
			{
				kind: "resource",
				resourceType: "artwork",
			},
			(target) => {
				return (
					<ButtonLink
						data-action={`open artwork ${target.resourceUid}`}
						className="mt-3 w-fit shadow-none"
						to="/studio/$projectId/artwork/$resourceUid/detail/overview"
						params={{
							projectId,
							resourceUid: target.resourceUid,
						}}
					>
						Open artwork {target.label}
					</ButtonLink>
				);
			},
		)
		.with(
			{
				kind: "resource",
				resourceType: "image",
			},
			() => {
				return (
					<ButtonLink
						data-action="open project images"
						className="mt-3 w-fit shadow-none"
						to="/studio/$projectId/project/detail/$sectionId"
						params={{
							projectId,
							sectionId: "images",
						}}
					>
						Open project images
					</ButtonLink>
				);
			},
		)
		.with(
			{
				kind: "resource",
				resourceType: "music",
			},
			(target) => (
				<ButtonLink
					data-action={`open music ${target.resourceUid}`}
					className="mt-3 w-fit shadow-none"
					to="/studio/$projectId/music/$resourceUid/$sectionId"
					params={{
						projectId,
						resourceUid: target.resourceUid,
						sectionId: "view",
					}}
				>
					Open music {target.label}
				</ButtonLink>
			),
		)
		.with(
			{
				kind: "resource",
				resourceType: "sfx",
			},
			(target) => (
				<ButtonLink
					data-action={`open sfx ${target.resourceUid}`}
					className="mt-3 w-fit shadow-none"
					to="/studio/$projectId/sfx/$resourceUid/$sectionId"
					params={{
						projectId,
						resourceUid: target.resourceUid,
						sectionId: "view",
					}}
				>
					Open SFX {target.label}
				</ButtonLink>
			),
		)
		.with(
			{
				kind: "project",
			},
			(target) => {
				return (
					<ButtonLink
						data-action={`edit project ${target.sectionId}`}
						className="mt-3 w-fit shadow-none"
						to="/studio/$projectId/project/form/$sectionId"
						params={{
							projectId,
							sectionId: target.sectionId,
						}}
					>
						Open project settings
					</ButtonLink>
				);
			},
		)
		.with(
			{
				kind: "resource",
				resourceType: "material",
			},
			() => (
				<ButtonLink
					data-action="open materials"
					className="mt-3 w-fit shadow-none"
					to="/studio/$projectId/materials"
					params={{
						projectId,
					}}
				>
					Open materials
				</ButtonLink>
			),
		)
		.exhaustive();
};

/** Renders structured build diagnostics without discarding their actionable Studio context. */
export const StudioBuildDiagnostics = ({
	diagnostics,
	project,
}: {
	readonly diagnostics: ReadonlyArray<GameDiagnosticSchema.Type>;
	readonly project: Pick<ProjectPayloadSchema.Type, "projectId" | "config" | "resources">;
}) => (
	<ul className="grid gap-3">
		{diagnostics.map((diagnostic, index) => {
			const printed = printStudioGameDiagnosticFn(diagnostic, project);
			return (
				<li
					key={`${diagnostic.code}-${diagnostic.source ?? "project"}-${diagnostic.path.join(".")}-${index}`}
					className="rounded-xl border-l-2 p-4 data-[ui-severity=error]:border-danger data-[ui-severity=error]:bg-danger/5 data-[ui-severity=warning]:border-warning data-[ui-severity=warning]:bg-warning/5"
					{...readDataUiFn({
						dataUi: "StudioBuildDiagnostic",
						state: {
							severity: diagnostic.severity,
						},
					})}
				>
					<div className="flex flex-wrap items-start justify-between gap-2">
						<div>
							<h3 className="font-semibold text-foreground">{printed.title}</h3>
							{printed.context === undefined ? null : (
								<p className="mt-0.5 text-xs font-medium text-muted">
									{printed.context}
								</p>
							)}
						</div>
						<span className="text-xs font-semibold uppercase tracking-wider text-muted">
							{printed.severity}
						</span>
					</div>
					<p className="mt-2 text-sm text-foreground">{printed.detail}</p>
					{printed.location === undefined ? null : (
						<p className="mt-2 break-all font-mono text-xs text-muted">
							{printed.code} · {printed.location}
						</p>
					)}
					{printed.targets.length === 0 ? null : (
						<div className="flex flex-wrap gap-2">
							{printed.targets.map((target) => (
								<StudioDiagnosticLink
									key={
										target.kind === "project"
											? `project-${target.sectionId}`
											: `${target.kind}-${target.label}`
									}
									projectId={project.projectId}
									target={target}
								/>
							))}
						</div>
					)}
				</li>
			);
		})}
	</ul>
);
