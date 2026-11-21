import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { match, P } from "ts-pattern";
import type { GameDiagnosticSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticSchema";
import type { SectionId } from "~studio/item-authoring/type/SectionId";
import { readSectionForPathFn } from "~studio/item-authoring/fn/readSectionForPathFn";
import { readProjectSectionForPathFn } from "~studio/project-authoring/fn/readProjectSectionForPathFn";
import type { StudioDiagnosticTarget } from "~studio/studio-build/type/StudioDiagnosticTarget";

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

/** Resolves the Items, resources or Project section that own one build diagnostic. */
export const readStudioGameDiagnosticTargetsFn = (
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
