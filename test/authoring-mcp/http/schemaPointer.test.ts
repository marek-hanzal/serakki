import Ajv2020 from "ajv/dist/2020";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { readSchemaDetailTextFx } from "~/authoring-mcp/tool/readSchemaDetailTextFx";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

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

it("retains the byte limit for the selected value", () => {
	const catalog = {
		Root: {
			description: "x".repeat(70_000),
		},
	};
	expect(() =>
		Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 0, "/description")),
	).toThrow("Schema response exceeds 64 KiB");
});

it("exposes Pointer selection through MCP and rejects invalid lookups without an open project", async () => {
	const leaf = z.string().min(3).meta({
		id: "pointer.HttpLeaf",
	});
	const root = z
		.object({
			"a/b~c": leaf,
		})
		.meta({
			id: "pointer.HttpRoot",
			examples: [
				{
					$ref: "pointer.HttpRoot",
				},
			],
		});
	try {
		const { ownership, port } = await createMcpHarness();
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(port);
		const callFn = (pointer?: unknown, resolveDepth = 0) =>
			client.callTool({
				name: "schema",
				arguments: {
					format: "json",
					id: "pointer.HttpRoot",
					resolveDepth,
					...(pointer === undefined
						? {}
						: {
								pointer,
							}),
				},
			});
		expect(await callFn("")).toEqual(await callFn());
		const selected = await callFn("/properties/a~1b~0c", 1);
		expect(selected.isError).not.toBe(true);
		const content = selected.content[0];
		if (content?.type !== "text") throw new Error("Missing schema text.");
		expect(JSON.parse(content.text)).toMatchObject({
			type: "string",
			minLength: 3,
		});
		expect((await callFn("/properties/a~1b~0c/properties/value", 2)).isError).toBe(true);
		const example = await callFn("/examples/0", 2);
		expect(example.content).toEqual([
			{
				type: "text",
				text: '{"$ref":"pointer.HttpRoot"}',
			},
		]);
		for (const pointer of [
			"properties",
			"/properties/bad~2escape",
			"/properties/missing",
			"/examples/01",
			"/examples/0suffix",
			"/examples/-",
			"/toString",
			42,
		]) {
			const rejected = await callFn(pointer);
			expect(rejected.isError, JSON.stringify(pointer)).toBe(true);
		}
	} finally {
		z.globalRegistry.remove(root);
		z.globalRegistry.remove(leaf);
	}
});
