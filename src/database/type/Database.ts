import type { ColumnType } from "kysely";

/** JSON text preserves exact UTF-16 identifiers, including NUL and unpaired surrogates. */
export interface Database {
	project: {
		id: string;
		state: string;
		descriptor: string;
	};
	project_seed: {
		projectId: string;
	};
	project_resource: {
		projectId: string;
		resourceId: string;
		version: string;
		url: string;
	};
	publication: {
		id: boolean;
		hash: string;
		payload: string;
		descriptors: string;
	};
	game: {
		id: string;
		payload: string;
	};
	save_package: {
		id: string;
	};
	save: {
		packageId: string;
		slot: string;
		savedAt: ColumnType<string, number, number>;
		bytes: Buffer;
	};
	preference: {
		id: string;
		value: string;
	};
	incident: {
		id: string;
		metadata: string;
		bytes: Buffer;
	};
}
