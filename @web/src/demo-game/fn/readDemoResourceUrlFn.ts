import type { z } from "zod";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";

/** A pack hash namespaces the CLI's flat portable media files. */
export const readDemoResourceUrlFn = (
	packUrl: string,
	resource: Pick<z.infer<typeof ResourceProjectionSchema>, "uid" | "type">,
) => {
	const project = packUrl.replace(/\/pack\.json(?:[?#].*)?$/, "/");
	return `${project}${readGameResourcePathFn(resource)}`;
};
