import { Buffer } from "node:buffer";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { readSchemaDetailTextFx } from "~studio/authoring-mcp/fx/readSchemaDetailTextFx";

it("rejects oversized overviews without truncation even when the source JSON fits", () => {
	const catalog = {
		Root: {
			properties: Object.fromEntries(
				Array.from(
					{
						length: 2500,
					},
					(_, index) => [
						`p${index}`,
						{},
					],
				),
			),
		},
	};
	const json = Effect.runSync(readSchemaDetailTextFx(catalog, "Root"));
	expect(Buffer.byteLength(json, "utf8")).toBeLessThan(64 * 1024);
	expect(() => Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 0, "", "text"))).toThrow(
		"Schema overview exceeds 64 KiB",
	);
	expect(
		Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 0, "/properties/p0", "text")),
	).toContain("root: schema");
});
