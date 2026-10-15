import type { ColumnType } from "kysely";

/** Application IDs preserve exact UTF-16 through JSON text; managed Auth references stay UUIDs. */
export interface Database {
	user_terms: {
		user: string;
		version: string;
		at: ColumnType<Date, Date, never>;
	};
	role: {
		id: string;
	};
	user_role: {
		user: string;
		role: string;
	};
	license: {
		id: string;
	};
	user_license: {
		user: string;
		license: string;
		from: ColumnType<Date | null, Date | null | undefined, Date | null>;
		to: ColumnType<Date | null, Date | null | undefined, Date | null>;
	};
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
