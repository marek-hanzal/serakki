import Ajv2020 from "ajv/dist/2020";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { readSchemaDetailTextFx } from "~/authoring-mcp/fx/readSchemaDetailTextFx";
it("selects before expansion and the response budget without visiting unrelated references", () => {
	const readUnrelatedFn = vi.fn(() => {
		throw new Error("Unrelated reference was visited.");
	});
	const catalog = {
		Root: {
			description: "x".repeat(70_000),
			properties: {
				value: {
					$ref: "Leaf",
					maxLength: 4,
				},
				unrelated: {
					$ref: "Unrelated",
				},
			},
		},
		Leaf: {
			type: "string",
			minLength: 3,
		},
		get Unrelated() {
			return readUnrelatedFn();
		},
	};
	const selected = JSON.parse(
		Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 1, "/properties/value")),
	);
	const validate = new Ajv2020({
		strict: false,
	}).compile(selected);
	expect(validate("abc")).toBe(true);
	expect(validate("ab")).toBe(false);
	expect(validate("abcde")).toBe(false);
	expect(readUnrelatedFn).not.toHaveBeenCalled();
	expect(() => Effect.runSync(readSchemaDetailTextFx(catalog, "Root"))).toThrow(
		"Schema response exceeds 64 KiB",
	);
});

it("keeps annotation selections literal and schema-map selections expandable", () => {
	const example = {
		$ref: "Leaf",
	};
	const catalog = {
		Root: {
			properties: {
				$ref: {
					$ref: "Leaf",
					examples: [
						example,
					],
				},
			},
			examples: [
				example,
			],
		},
		Leaf: {
			type: "string",
			minLength: 3,
		},
	};
	const readFn = (pointer: string) =>
		JSON.parse(Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 2, pointer)));
	expect(readFn("/examples/0")).toEqual(example);
	expect(readFn("/properties/$ref/examples")).toEqual([
		example,
	]);
	expect(readFn("/properties")).toEqual({
		$ref: {
			examples: [
				example,
			],
			allOf: [
				{
					type: "string",
					minLength: 3,
				},
			],
		},
	});
});

it("anchors detached local references to their original schema resource", () => {
	const catalog = {
		Root: {
			type: "object",
			properties: {
				value: {
					$ref: "#/$defs/Local",
				},
			},
			$defs: {
				Local: {
					type: "string",
					minLength: 3,
				},
			},
		},
	};
	const selected = JSON.parse(
		Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 2, "/properties/value")),
	);
	expect(selected).toEqual({
		$ref: "Root#/$defs/Local",
	});
	const validate = new Ajv2020({
		strict: false,
	})
		.addSchema(catalog.Root, "Root")
		.compile(selected);
	expect(validate("abc")).toBe(true);
	expect(validate("ab")).toBe(false);
});
