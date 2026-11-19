import { z } from "zod";

import { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";

/** The generated schema for the complete portable authoring snapshot. */
export const GameProjectJsonSchema = (() => {
	const schema = z.toJSONSchema(ProjectSchema, {
		io: "input",
		reused: "inline",
		target: "draft-2020-12",
	});
	const rootId = schema.$id;
	if (typeof rootId !== "string")
		throw new Error("The exported JSON Schema requires a root $id.");

	const visitFn = (value: unknown): void => {
		if (Array.isArray(value)) {
			for (const child of value) visitFn(child);
			return;
		}
		if (typeof value !== "object" || value === null) return;
		const reference: unknown = Reflect.get(value, "$ref");
		if (typeof reference === "string" && reference.startsWith("#/$defs/"))
			Reflect.set(value, "$ref", `${rootId}${reference}`);
		for (const child of Object.values(value)) visitFn(child);
	};
	visitFn(schema);
	return schema;
})();
