import { Effect } from "effect";
import { loadGameDirectoryFx } from "~/game-catalog/fx/loadGameDirectoryFx";
import type { LoadedGameDirectoryResource } from "~/game-catalog/fx/readGameDirectoryCandidatesFx";

const avatarRoles = [
	"avatar-01",
	"avatar-02",
	"avatar-03",
	"avatar-04",
	"avatar-05",
	"avatar-06",
	"avatar-07",
	"avatar-08",
] as const;

const readAboutPortraitResourcesFn = (payload: {
	readonly config: {
		readonly resources: Readonly<Record<string, string>>;
	};
	readonly resources: ReadonlyArray<LoadedGameDirectoryResource>;
}) => {
	const resourceById = new Map(
		payload.resources.map((resource) => [
			resource.uid,
			resource,
		]),
	);
	return avatarRoles.flatMap((role) => {
		const resourceUid = payload.config.resources[role];
		if (resourceUid === undefined) return [];
		const resource = resourceById.get(resourceUid);
		return resource === undefined
			? []
			: [
					resource,
				];
	});
};

/** Resolves canonical Serakki About portraits to lazy installed-resource URLs. */
export const createAboutPortraitImagesFx = Effect.fn("createAboutPortraitImagesFx")(
	(packageId: string | null) =>
		Effect.gen(function* () {
			if (packageId === null) return [];
			const loaded = yield* loadGameDirectoryFx({
				packageId,
			});
			return readAboutPortraitResourcesFn(loaded.payload).map(({ url }) => url);
		}),
);
