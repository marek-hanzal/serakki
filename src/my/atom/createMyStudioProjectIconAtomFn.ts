import { Effect } from "effect";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import type { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";

/** Each catalog receipt pins its canonical icon version until the mounted card retires. */
export const createMyStudioProjectIconAtomFn = (candidate: ProjectCandidateSchema.Type) =>
	RendererCommandRuntime.atom(
		Effect.gen(function* () {
			if (candidate.type !== "valid") return undefined;
			if (candidate.iconUrl !== undefined) return candidate.iconUrl;
			const repository = yield* ProjectRepository;
			const project = yield* repository.readProjectFx(candidate.project.projectId);
			const iconUid = project?.config.resources.icon;
			const icon = project?.resources.find((resource) => resource.uid === iconUid);
			if (icon === undefined) return undefined;
			const urls = yield* ProjectResourceUrls;
			const session = yield* urls.openSessionFx;
			return session.readUrlFn({
				projectId: candidate.project.projectId,
				resourceUid: icon.uid,
				version: icon.version,
			});
		}),
	);
