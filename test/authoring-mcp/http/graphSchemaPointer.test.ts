import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { z } from "zod";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";
import { toolTextFn } from "./graphQuery.test/fixture";

afterEach(cleanupMcpHarnesses);

it("selects exact graph discovery values over HTTP without a project and preserves the complete default document", async () => {
	const { ownership, port } = await createMcpHarness();
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const readFn = (pointer?: string) =>
		client.callTool({
			name: "graph_schema_json",
			arguments:
				pointer === undefined
					? {}
					: {
							pointer,
						},
		});
	const whole = toolTextFn(await readFn());
	expect(toolTextFn(await readFn(""))).toBe(whole);
	const document = z
		.object({
			semantics: z.object({
				flow: z.string(),
			}),
			admission: z.object({
				jsonSchemaComplete: z.boolean(),
			}),
			querySchema: z.unknown(),
			examples: z.array(z.unknown()),
		})
		.parse(JSON.parse(whole));
	for (const [pointer, expected] of [
		[
			"/semantics/flow",
			document.semantics.flow,
		],
		[
			"/admission/jsonSchemaComplete",
			document.admission.jsonSchemaComplete,
		],
		[
			"/querySchema",
			document.querySchema,
		],
		[
			"/examples",
			document.examples,
		],
		[
			"/examples/0",
			document.examples[0],
		],
	] as const) {
		const selected = toolTextFn(await readFn(pointer));
		expect(selected).toBe(JSON.stringify(expected));
	}
});

it("reports Pointer lookup and input failures as tool errors instead of successful graph documents", async () => {
	const { ownership, port } = await createMcpHarness();
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	for (const pointer of [
		"/semantics/missing",
		"semantics/flow",
		"/examples/01",
		"/examples/99999",
		"/toString",
		4,
	]) {
		const result = await client.callTool({
			name: "graph_schema_json",
			arguments: {
				pointer,
			},
		});
		expect(result.isError, JSON.stringify(pointer)).toBe(true);
	}
});
