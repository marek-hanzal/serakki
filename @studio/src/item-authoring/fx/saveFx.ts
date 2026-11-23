import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Effect } from "effect";
import { publishStudioProjectFx } from "~studio/authoring-session/fx/publishStudioProjectFx";
import { saveWithRepositoryFx } from "~studio/item-authoring/fx/saveWithRepositoryFx";
import type { GameConfig } from "~/game-config/type/GameConfig";

export namespace saveFx {
	export interface Props {
		readonly config: GameConfig;
		readonly expectedRevision: number;
		readonly createOnly?: boolean;
		readonly onCommittedFn?: () => void;
		readonly item: ItemSchema.Type;
		readonly projectId: string;
	}
}

/** Saves only the current Item under one publication boundary. */
export const saveFx = Effect.fn("saveStudioItemFx")(function* ({
	config,
	expectedRevision,
	createOnly,
	onCommittedFn,
	item: candidate,
	projectId,
}: saveFx.Props) {
	const admission = yield* ProjectWriteAdmission;
	yield* Effect.yieldNow;
	return yield* admission.admitWriteFx(
		"upsert-item",
		Effect.uninterruptible(
			Effect.gen(function* () {
				const { commit, item } = yield* saveWithRepositoryFx({
					config,
					expectedRevision,
					createOnly,
					item: candidate,
					projectId,
				});
				try {
					onCommittedFn?.();
				} catch {
					// Optional form acknowledgement cannot stop publication of accepted source.
				}
				yield* publishStudioProjectFx(projectId, {
					commit,
				});
				return item;
			}),
		),
	);
});
