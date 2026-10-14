import { Effect } from "effect";

import { formatGameIncidentTextBundleFn } from "~/game-incident/fn/formatGameIncidentTextBundleFn";
import type { GameIncidentReport } from "~/game-incident/type/GameIncidentReport";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameIncidentSnapshotSchema } from "~/game-incident/schema/GameIncidentSnapshotSchema";

import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";

export namespace writeLastGameIncidentFx {
	export interface Props {
		readonly directory: GameDirectoryDescriptor;
		readonly config: GameConfig;
		readonly report: GameIncidentReport;
		readonly saveBytes: Uint8Array;
	}
}

/** Starts the best-effort renderer-to-main write of one disposable failed-session environment. */
export const writeLastGameIncidentFx = Effect.fnUntraced(function* ({
	directory,
	config,
	report,
	saveBytes,
}: writeLastGameIncidentFx.Props) {
	const storage = yield* GameIncidentStorage;
	yield* storage.writeFx({
		gameJson: JSON.stringify({
			config: serializeGameConfigFn(config),
			version: directory.version,
			serakki: directory.serakki,
			contentHash: directory.contentHash,
		} satisfies GameIncidentSnapshotSchema.Type),
		saveBytes: new Uint8Array(saveBytes),
		text: formatGameIncidentTextBundleFn(report),
	});
});
