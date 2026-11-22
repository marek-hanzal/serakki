import { Effect } from "effect";
import { DefaultAtmosphereLighting } from "~studio/atmosphere-authoring/constant/DefaultAtmosphereLighting";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { allocateProjectUidFx } from "~studio/project-authoring/fx/allocateProjectUidFx";
import { readProjectOwnedUidsFn } from "~studio/game-config-source/fn/readProjectOwnedUidsFn";

/** Presets and copied timelines acquire fresh phase identities within this destination draft. */
export const createAtmosphereDraftFx = Effect.fn("createAtmosphereDraftFx")(function* ({
	project,
	lighting = DefaultAtmosphereLighting,
}: {
	readonly project: ProjectPayloadSchema.Type;
	readonly lighting?: AtmosphereLightingSchema.Type;
}) {
	const occupied = new Set(
		readProjectOwnedUidsFn(
			project.config,
			project.resources.map(({ uid }) => uid),
		),
	);
	const uid = yield* allocateProjectUidFx(occupied);
	occupied.add(uid);
	const phases = yield* Effect.forEach(lighting.phases, (phase) =>
		Effect.gen(function* () {
			const phaseUid = yield* allocateProjectUidFx(occupied);
			occupied.add(phaseUid);
			return {
				...structuredClone(phase),
				uid: phaseUid,
			};
		}),
	);
	return {
		uid,
		title: "",
		lighting: {
			...structuredClone(lighting),
			phases,
		},
	};
});
