import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { Effect } from "effect";
import type { PackChannelSchema } from "../schema/PackChannelSchema";
import { CatalogStorageSchema } from "../schema/CatalogStorageSchema";
import { createStoragePackCatalogFx } from "./createStoragePackCatalogFx";

/** Terraform admits every channel before S3 Sync may publish these local artifacts. */
export const writePackCatalogArtifactFx = Effect.fn("writePackCatalogArtifactFx")(function* ({
	output,
	channel,
	storage,
}: writePackCatalogArtifactFx.Props) {
	const source = yield* Effect.try(() => CatalogStorageSchema.element.parse(storage));
	const catalog = yield* createStoragePackCatalogFx([
		source,
	]);
	const projection = yield* catalog.readFx(source.url);
	if (projection.channel !== channel)
		return yield* Effect.fail(new Error("Catalog storage has a different channel identity."));
	const body = JSON.stringify(projection);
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

export namespace writePackCatalogArtifactFx {
	export interface Props {
		readonly output: string;
		readonly channel: PackChannelSchema.Type["channel"];
		readonly storage: unknown;
	}
}
