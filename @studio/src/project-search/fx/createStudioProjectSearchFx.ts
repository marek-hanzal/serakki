import type { z } from "zod";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { Effect } from "effect";

import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { readItemSearchTermsFn } from "~studio/item-definition/fn/readItemSearchTermsFn";

import type { StudioProjectSearch } from "~studio/project-search/type/StudioProjectSearch";

/** Empty queries need no index; the first real query acquires one for this catalog. */
const createCatalogSearchFx = <Value>(
	readValuesFn: () => readonly Value[],
	readCandidateFn: (value: Value) => createFuzzySearchFn.Candidate<Value>,
) =>
	Effect.sync(() => {
		let values: readonly Value[] | undefined;
		let searchFn: ((query: string) => readonly Value[]) | undefined;
		return (query: string): readonly Value[] => {
			values ??= readValuesFn();
			if (query.trim() === "") return values;
			searchFn ??= createFuzzySearchFn({
				candidates: values.map(readCandidateFn),
			});
			return searchFn(query);
		};
	});

/** Owns only snapshot-local indexes; callers apply live Notes/identity filters to ranked results. */
export const createStudioProjectSearchFx = Effect.fn("createStudioProjectSearchFx")(function* (
	project: Pick<ProjectPayloadSchema.Type, "config" | "resources">,
) {
	const searchItemsFn = yield* createCatalogSearchFx(
		() =>
			Array.from(project.config.itemById.values()).sort((left, right) =>
				left.title.localeCompare(right.title),
			),
		(item) => ({
			...readItemSearchTermsFn(item),
			value: item,
		}),
	);
	const catalogs = {
		artwork: project.resources.filter(({ type }) => type === "artwork"),
		image: project.resources.filter(({ type }) => type === "image"),
		music: project.resources.filter(({ type }) => type === "music"),
		sfx: project.resources.filter(({ type }) => type === "sfx"),
	};
	const readReferenceCandidateFn = (resource: z.infer<typeof ResourceProjectionSchema>) => ({
		terms: [
			resource.uid,
			resource.title,
		],
		value: resource,
	});
	const referenceSearch = {
		artwork: yield* createCatalogSearchFx(() => catalogs.artwork, readReferenceCandidateFn),
		image: yield* createCatalogSearchFx(() => catalogs.image, readReferenceCandidateFn),
		music: yield* createCatalogSearchFx(() => catalogs.music, readReferenceCandidateFn),
		sfx: yield* createCatalogSearchFx(() => catalogs.sfx, readReferenceCandidateFn),
	};
	const searchArtworkFn = yield* createCatalogSearchFx(
		() => catalogs.artwork,
		(resource) => ({
			terms: [
				resource.uid,
				resource.title,
				resource.type,
				"AVIF",
				"image",
			],
			value: resource,
		}),
	);
	const searchImagesFn = yield* createCatalogSearchFx(
		() => catalogs.image,
		(resource) => ({
			terms: [
				resource.uid,
				resource.title,
				"AVIF",
				"image",
			],
			value: resource,
		}),
	);
	return {
		searchItemsFn,
		searchArtworkFn,
		searchImagesFn,
		searchResourcesFn: (type: ResourceTypeSchema.Type, query: string) =>
			type === "material" ? [] : referenceSearch[type](query),
	} satisfies StudioProjectSearch;
});
