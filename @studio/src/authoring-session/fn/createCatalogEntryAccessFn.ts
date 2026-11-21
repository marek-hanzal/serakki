import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

export namespace createCatalogEntryAccessFn {
	/** One uid-keyed config list: where the entries are read from and how a new list is written back. */
	export interface Entries<Value> {
		readonly readFn: (config: ProjectPayloadSchema.Type["config"]) => readonly Value[];
		readonly writeFn: (
			config: GameConfigSchema.Type,
			entries: Value[],
		) => GameConfigSchema.Type;
	}
}

/** A deleted entry is filtered out, a new one appended and an edited one replaced in place. */
export const createCatalogEntryAccessFn = <
	Value extends {
		readonly uid: number;
	},
>(
	{
		uid,
		isNew,
	}: {
		readonly uid: number;
		readonly isNew: boolean;
	},
	{ readFn, writeFn }: createCatalogEntryAccessFn.Entries<Value>,
) => ({
	readDefinitionFn: (project: ProjectPayloadSchema.Type) =>
		readFn(project.config).find((entry) => entry.uid === uid),
	replaceConfigFn: (project: ProjectPayloadSchema.Type, replacement: Value | undefined) => {
		const entries = readFn(project.config);
		const config = serializeGameConfigFn(project.config);
		if (replacement === undefined)
			return writeFn(
				config,
				entries.filter((entry) => entry.uid !== uid),
			);
		if (isNew)
			return writeFn(config, [
				...entries,
				replacement,
			]);
		return writeFn(
			config,
			entries.map((entry) => (entry.uid === uid ? replacement : entry)),
		);
	},
});
