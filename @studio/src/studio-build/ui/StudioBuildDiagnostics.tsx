import type { z } from "zod";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { match, P } from "ts-pattern";
import { readGameDiagnosticPresentationFn } from "~studio/game-config-diagnostic/fn/readGameDiagnosticPresentationFn";
import type { GameDiagnosticSchema } from "~/game-config-diagnostic/schema/GameDiagnosticSchema";
import type { SectionId } from "~studio/item-authoring/type/SectionId";
import { readSectionForPathFn } from "~studio/item-authoring/fn/readSectionForPathFn";
import type { ProjectSectionId } from "~studio/project-authoring/type/ProjectSectionId";
import { readProjectSectionForPathFn } from "~studio/project-authoring/fn/readProjectSectionForPathFn";
import { ButtonLink } from "~studio/ui/ui/ButtonLink";
import { readDataUiFn } from "~studio/ui/fn/readDataUiFn";

type StudioDiagnosticTarget =
	| {
			readonly kind: "item";
			readonly itemUid: number;
			readonly sectionId: SectionId;
			readonly label: string;
	  }
	| {
			readonly kind: "resource";
			readonly resourceUid: number;
			readonly resourceType: z.infer<typeof ResourceProjectionSchema>["type"];
			readonly label: string;
	  }
	| {
			readonly kind: "project";
			readonly sectionId: ProjectSectionId;
	  };

interface StudioGameDiagnosticPresentation {
	readonly code: GameDiagnosticSchema.Type["code"];
	readonly severity: GameDiagnosticSchema.Type["severity"];
	readonly title: string;
	readonly detail: string;
	readonly context?: string;
	readonly location?: string;
	readonly targets: ReadonlyArray<StudioDiagnosticTarget>;
}

const readItemUidFromPathFn = (path: ReadonlyArray<PropertyKey>) =>
	match({
		owner: path[0],
		key: path[1],
	})
		.with(
			{
				owner: "items",
				key: P.select(P.union(P.string, P.number)),
			},
			(key) => {
				const parsed =
					typeof key === "string" ? IdKeySchema.safeParse(key) : IdSchema.safeParse(key);
				return parsed.success ? parsed.data : undefined;
			},
		)
		.otherwise(() => undefined);

const readDiagnosticItemUidsFn = (diagnostic: GameDiagnosticSchema.Type): ReadonlyArray<number> => {
	return match(diagnostic)
		.with(
			{
				code: "line:duplicate-uid",
			},
			(diagnostic) => {
				return diagnostic.ownerItemUid === undefined
					? []
					: [
							diagnostic.ownerItemUid,
						];
			},
		)
		.with(
			{
				code: "config:key-uid-mismatch",
			},
			(diagnostic) => {
				return diagnostic.entity === "item"
					? [
							diagnostic.key,
						]
					: [];
			},
		)
		.otherwise((diagnostic) => {
			return [
				readItemUidFromPathFn(diagnostic.path),
			].filter((itemUid): itemUid is number => itemUid !== undefined);
		});
};

const readOwnedItemSectionFn = (diagnostic: GameDiagnosticSchema.Type): SectionId | undefined => {
	return match(diagnostic.code)
		.returnType<SectionId | undefined>()
		.with("resource:missing", () => {
			return "artwork";
		})
		.otherwise(() => {
			return undefined;
		});
};

const readStudioGameDiagnosticTargetsFn = (
	diagnostic: GameDiagnosticSchema.Type,
	project: Pick<ProjectPayloadSchema.Type, "config" | "resources">,
): ReadonlyArray<StudioDiagnosticTarget> => {
	const itemSection = readOwnedItemSectionFn(diagnostic);
	const itemTargets = [
		...new Set(readDiagnosticItemUidsFn(diagnostic)),
	].flatMap((itemUid) => {
		const item = project.config.itemById.get(itemUid);
		const pathSection =
			item === undefined ? undefined : readSectionForPathFn(diagnostic.path.slice(2), item);
		return item === undefined
			? []
			: [
					{
						kind: "item",
						itemUid: item.uid,
						sectionId:
							pathSection === "interval"
								? pathSection
								: (itemSection ?? pathSection ?? "identity"),
						label: item.title,
					} satisfies StudioDiagnosticTarget,
				];
	});
	if (itemTargets.length > 0) return itemTargets;
	const resource = match(diagnostic)
		.with(
			{
				code: P.union("resource:duplicate", "resource:unused"),
			},
			({ resourceUid }) =>
				project.resources.find((candidate) => candidate.uid === resourceUid),
		)
		.otherwise(() => undefined);
	if (resource !== undefined)
		return [
			{
				kind: "resource",
				resourceUid: resource.uid,
				resourceType: resource.type,
				label: String(resource.uid),
			} satisfies StudioDiagnosticTarget,
		];
	if (diagnostic.code === "source:json-invalid") return [];
	return [
		{
			kind: "project",
			sectionId: readProjectSectionForPathFn(diagnostic.path),
		} satisfies StudioDiagnosticTarget,
	];
};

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
	const studioEntry = useStudioEntry();

	return match(target)
		.with(
			{
				kind: "item",
			},
			(target) => {
				return (
					<ButtonLink
						data-action={`edit item ${target.itemUid} ${target.sectionId}`}
						from={studioEntry}
						className="mt-3 w-fit shadow-none"
						to="./items/$itemUid/form/$sectionId"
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
						from={studioEntry}
						className="mt-3 w-fit shadow-none"
						to="./artwork/$resourceUid/detail/overview"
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
						from={studioEntry}
						className="mt-3 w-fit shadow-none"
						to="./project/detail/$sectionId"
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
					from={studioEntry}
					className="mt-3 w-fit shadow-none"
					to="./music/$resourceUid/$sectionId"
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
					from={studioEntry}
					className="mt-3 w-fit shadow-none"
					to="./sfx/$resourceUid/$sectionId"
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
						from={studioEntry}
						className="mt-3 w-fit shadow-none"
						to="./project/form/$sectionId"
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
					from={studioEntry}
					className="mt-3 w-fit shadow-none"
					to="./materials"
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
