import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { Effect } from "effect";
import { z } from "zod";
import { ProductSchema } from "../schema/ProductSchema";

/** Terraform supplies applied Product and Price fields; this owner grants no remote write capability. */
export const writeStripeCatalogArtifactFx = Effect.fn("writeStripeCatalogArtifactFx")(function* ({
	output,
	products,
}: writeStripeCatalogArtifactFx.Props) {
	const admitted = yield* Effect.try(() => z.array(ProductSchema).parse(products));
	const body = JSON.stringify(admitted);
	yield* Effect.tryPromise(async () => {
		await mkdir(dirname(output), {
			recursive: true,
		});
		await writeFile(output, body);
	});
	return {
		sha256: createHash("sha256").update(body).digest("hex"),
	};
});

export namespace writeStripeCatalogArtifactFx {
	export interface Props {
		readonly output: string;
		readonly products: unknown;
	}
}
