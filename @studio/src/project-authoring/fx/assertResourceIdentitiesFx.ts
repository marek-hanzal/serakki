import type { z } from "zod";
import { Effect } from "effect";
import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { readPortablePathCollisionFn } from "~studio/game-directory/fn/readPortablePathCollisionFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { type ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";

/** Resource body and pack files must stay distinct on every portable file system. */
export const assertResourceIdentitiesFx = (
	resources: readonly z.infer<typeof ResourceProjectionSchema>[],
	operation: ProjectRepositoryOperation,
) =>
	Effect.gen(function* () {
		const targets: string[] = [];
		for (const resource of resources) {
			targets.push(
				`${resource.type}/${resource.uid}.${readResourceExtensionFn(resource.type)}`,
			);
			if (resource.type === "image" || resource.type === "artwork")
				targets.push(`${resource.type}/${resource.uid}.pack.avif`);
		}
		const collision = readPortablePathCollisionFn(targets);
		if (collision !== undefined)
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation,
					message: `Resource files ${JSON.stringify(collision.previous)} and ${JSON.stringify(collision.target)} collide.`,
				}),
			);
	});
