import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { NoteSchema } from "~/project-note/schema/NoteSchema";

const descriptorSchema = z.strictObject({
	packageId: IdSchema,
	filename: z.string(),
	source: z.enum([
		"bundled",
		"user",
	]),
	isDefault: z.boolean().optional(),
	overridesBundled: z.boolean(),
	contentHash: z.string().regex(/^[a-f0-9]{64}$/),
	title: z.string(),
	runtime: GameRuntimeEnumSchema,
	iconUrl: z.url().optional(),
	version: z.string().min(1),
	serakki: z.string().min(1),
	projectRevision: z.number().int().nonnegative(),
});

/** Build-produced HTTP seed data; media bodies remain outside the API bundle. */
export const HostedPublicationSchema = z
	.strictObject({
		games: z.array(
			z.strictObject({
				descriptor: descriptorSchema,
				config: GameConfigSchema,
				resources: z.array(
					z.strictObject({
						uid: IdSchema,
						type: ResourceTypeSchema,
						url: z.url(),
					}),
				),
			}),
		),
		projects: z.array(
			z.strictObject({
				project: ProjectPayloadSchema,
				notes: z.array(NoteSchema),
				resources: z.array(
					z.strictObject({
						uid: IdSchema,
						version: z.string().min(1),
						url: z.url(),
					}),
				),
			}),
		),
	})
	.superRefine((publication, context) => {
		const projectIds = new Set<string>();
		for (const [index, seed] of publication.projects.entries()) {
			if (
				projectIds.has(seed.project.projectId) ||
				seed.project.projectId !== seed.project.config.meta.id
			)
				context.addIssue({
					code: "custom",
					message: "Seed project identities must be unique and match their config.",
					path: [
						"projects",
						index,
					],
				});
			projectIds.add(seed.project.projectId);
			if (seed.notes.some((note) => note.projectId !== seed.project.projectId))
				context.addIssue({
					code: "custom",
					message: "Seed Notes must belong to their containing project.",
					path: [
						"projects",
						index,
						"notes",
					],
				});
			if (
				seed.resources.length !== seed.project.resources.length ||
				seed.project.resources.some(
					(resource) =>
						seed.resources.filter(
							(location) =>
								location.uid === resource.uid &&
								location.version === resource.version,
						).length !== 1,
				)
			)
				context.addIssue({
					code: "custom",
					message: "Every seed resource requires exactly one matching versioned URL.",
					path: [
						"projects",
						index,
						"resources",
					],
				});
		}
		const gameIds = new Set<string>();
		for (const [index, game] of publication.games.entries()) {
			if (
				gameIds.has(game.descriptor.packageId) ||
				game.descriptor.packageId !== game.config.meta.id ||
				game.descriptor.runtime !== game.config.meta.runtime
			)
				context.addIssue({
					code: "custom",
					message: "Published game identities must be unique and match their config.",
					path: [
						"games",
						index,
					],
				});
			gameIds.add(game.descriptor.packageId);
			if (new Set(game.resources.map(({ uid }) => uid)).size !== game.resources.length)
				context.addIssue({
					code: "custom",
					message: "Published game resource identities must be unique.",
					path: [
						"games",
						index,
						"resources",
					],
				});
		}
	});

export type HostedPublicationSchema = typeof HostedPublicationSchema;
export namespace HostedPublicationSchema {
	export type Type = z.infer<HostedPublicationSchema>;
}
