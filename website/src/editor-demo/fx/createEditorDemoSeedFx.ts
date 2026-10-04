import { Effect } from "effect";

import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { createMemoryProjectRepositoryFx } from "~/project-authoring/memory/fx/createMemoryProjectRepositoryFx";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { readWebsiteTemplateFn } from "../../playground/fn/readWebsiteTemplateFn";
import { websitePlayground } from "../../playground/config/websitePlayground";
import { readWebsiteBindingIssueFn } from "../../playground/fn/readWebsiteBindingIssueFn";
import { readPlaygroundConfigFn } from "../../playground/fn/readPlaygroundConfigFn";

/** One browser-only editable projection of the packed playground; no native authoring host is installed. */
export const createEditorDemoSeedFx = Effect.fn("createEditorDemoSeedFx")(function* () {
	const uid = readWebsiteTemplateFn(websitePlayground.config, "editor")?.uid;
	const issue = readWebsiteBindingIssueFn(websitePlayground, {
		kind: "board",
		slot: "editor",
	});
	if (uid === undefined || issue !== undefined)
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "create-project",
				message: issue ?? "Missing Editor Template.",
			}),
		);
	const config = readPlaygroundConfigFn(websitePlayground.config, uid);
	const project = yield* Effect.try({
		try: () =>
			ProjectPayloadSchema.parse({
				projectId: config.meta.id,
				title: config.meta.title,
				version: websitePlayground.version,
				createdAtMs: 0,
				updatedAtMs: 0,
				revision: websitePlayground.projectRevision,
				config,
				resources: websitePlayground.resources.map(
					({ url: _url, renditions: _renditions, ...resource }) => resource,
				),
			}),
		catch: (cause) =>
			new ProjectRepositoryError({
				operation: "create-project",
				message: "The packed Editor playground could not be admitted.",
				cause,
			}),
	});
	return {
		projects: [
			project,
		],
		resources: websitePlayground.resources.map((resource) => ({
			identity: {
				projectId: project.projectId,
				resourceUid: resource.uid,
				version: resource.version,
			},
			source: {
				url: resource.url,
			},
		})),
	} satisfies createMemoryProjectRepositoryFx.Props;
});
