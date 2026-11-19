import { assignProjectInitialSpaceFn } from "~studio/project-authoring/fn/assignProjectInitialSpaceFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { commitProjectConfigFx } from "~studio/authoring-mcp/fx/commitProjectConfigFx";

/** Changes eager global initialization without changing the shared definition. */
export const updateStartSpaceFx = Effect.fn("updateStartSpaceFx")(function* ({
	change,
	spaceUid,
	notifyProjectChangedFn,
	project,
	repository,
}: {
	readonly change:
		| {
				readonly type: "set";
		  }
		| {
				readonly type: "remove";
		  };
	readonly spaceUid: number;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly project: ProjectPayloadSchema.Type;
	readonly repository: ProjectRepository.Service;
}) {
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
	yield* commitProjectConfigFx({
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
	});
	return [
		change.type === "set"
			? "Enabled Space initialization at startup."
			: "Removed Space initialization at startup.",
		`Project ID: ${project.projectId}`,
		`Space UID: ${spaceUid}`,
	].join("\n");
});
