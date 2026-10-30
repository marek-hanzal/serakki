import { assignProjectInitialSpaceFn } from "~/project-authoring/fn/assignProjectInitialSpaceFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";
import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { commitProjectConfigFx } from "~/authoring-mcp/fx/commitProjectConfigFx";

/** Changes eager global initialization without changing the shared definition. */
export const updateStartSpaceFx = Effect.fn("updateStartSpaceFx")(function* ({
	change,
	spaceUid,
	notifyProjectChangedFn,
	project,
	repository,
	revision,
}: {
	readonly change:
		| {
				readonly type: "set";
		  }
		| {
				readonly type: "remove";
		  };
	readonly spaceUid: string;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly project: ProjectPayloadSchema.Type;
	readonly repository: ProjectRepository.Service;
	readonly revision: number;
}) {
	if (revision !== project.revision)
		return yield* Effect.fail(
			new Error(`Revision ${revision} is stale; read project_json again.`),
		);
	if (!project.config.spaces.some(({ uid }) => uid === spaceUid))
		return yield* Effect.fail(
			new Error(`Space ${spaceUid} does not exist in the open project.`),
		);
	const previous = project.config.start.initialSpaceUids;
	if (change.type === "remove" && spaceUid === project.config.start.currentSpaceUid)
		return yield* Effect.fail(
			new Error(
				"The starting Space must be initialized at startup. Select another starting Space before removing it.",
			),
		);
	if (change.type === "remove" && !previous.includes(spaceUid))
		return yield* Effect.fail(new Error(`Space ${spaceUid} is not initialized at startup.`));
	const initialSpaceUids = assignProjectInitialSpaceFn(previous, spaceUid, change.type === "set");
	const commit = yield* commitProjectConfigFx({
		config: {
			...serializeGameConfigFn(project.config),
			start: {
				...project.config.start,
				initialSpaceUids,
			},
		},
		notifyProjectChangedFn,
		project,
		repository,
		revision,
	});
	return [
		change.type === "set"
			? "Enabled Space initialization at startup."
			: "Removed Space initialization at startup.",
		`Project ID: ${project.projectId}`,
		`Space UID: ${spaceUid}`,
		`Revision: ${commit.revision}`,
	].join("\n");
});
