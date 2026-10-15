import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import type { PostgresProjectStateSchema } from "~/project-authoring/postgres/schema/PostgresProjectStateSchema";

/** The canonical record excludes transport title and stores resource descriptors separately. */
export const serializePostgresProjectStateFn = (state: PostgresProjectStateSchema.Type) => {
	const { title: _title, resources, ...record } = serializeProjectFn(state.project);
	return {
		record,
		resources,
		notes: state.notes,
		locations: state.locations,
	};
};
