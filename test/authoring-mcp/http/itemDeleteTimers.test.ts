import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";

import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const existsRuleFn = (itemUid: string, duplicate = false) => {
	const condition = {
		type: "exists" as const,
		query: {
			distance: "far" as const,
			selector: {
				type: "item" as const,
				itemUid,
			},
		},
	};
	const when: [
		typeof condition,
		...Array<typeof condition>,
	] = [
		condition,
	];
	if (duplicate) when.push(condition);
	return {
		type: "enable" as const,
		when,
	};
};

it("previews exact Lifetime and Interval rule removal through public MCP reads and delete", async () => {
	const marker = {
		...editorTestPayload.config.items.water,
		uid: "marker",
		title: "Marker",
	};
	const keep = {
		...marker,
		uid: "keep",
		title: "Keep",
	};
	const owner = {
		...marker,
		uid: "owner",
		title: "Timer Owner",
		lifetime: {
			durationMs: 4321,
			enable: false,
			rules: [
				existsRuleFn("marker", true),
			],
		},
		interval: {
			intervalMs: 1000,
			enable: true,
			rules: [
				existsRuleFn("keep"),
				existsRuleFn("marker"),
			],
		},
		lines: [
			createLine({
				uid: "independent-line",
			}),
		],
	};
	const { ownership, port, repository } = await createMcpHarness();
	const projectId = "item-delete-timers";
	const created = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...editorTestPayload.config,
				meta: {
					...editorTestPayload.config.meta,
					id: projectId,
				},
				items: {
					...editorTestPayload.config.items,
					marker,
					keep,
					owner,
				},
			},
			resources: editorTestPayload.resources,
		}),
	);
	ownership.setProjectContextFn(projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const readItemFn = async (itemUid: string) => {
		const result = await client.callTool({
			name: "item_json",
			arguments: {
				itemUid,
			},
		});
		const content = result.content[0];
		if (content?.type !== "text") throw new Error(`Missing item_json for ${itemUid}.`);
		return JSON.parse(content.text) as {
			revision: number;
			item: unknown;
		};
	};
	const before = await readItemFn("owner");
	expect(before).toEqual({
		revision: created.revision,
		item: owner,
	});

	const preview = await client.callTool({
		name: "item_delete_impact",
		arguments: {
			itemUid: "marker",
		},
	});
	const text = preview.content[0]?.type === "text" ? preview.content[0].text : "";
	expect(preview.isError).not.toBe(true);
	expect(text).toContain(`Revision: ${created.revision}`);
	expect(text).toContain("Safe delete: no");
	expect(text).toContain("items.owner.lifetime.rules.0.when.0.query.selector.itemUid");
	expect(text).toContain("items.owner.interval.rules.1.when.0.query.selector.itemUid");
	expect(text).toContain("Timer rules removed (timers retained):");
	expect(text).toContain("lifetime rule items.owner.lifetime.rules.0 from Timer Owner (owner)");
	expect(text).toContain("interval rule items.owner.interval.rules.1 from Timer Owner (owner)");
	expect(text).not.toContain("interval rule items.owner.interval.rules.0 from");
	expect(text.match(/lifetime rule items\.owner\.lifetime\.rules\.0 from/g)).toHaveLength(1);
	expect(text).toContain("Lines removed: none");
	expect(text).toContain("Merge rules removed: none");

	for (const { revision, force } of [
		{
			revision: created.revision,
			force: false,
		},
		{
			revision: created.revision + 1,
			force: true,
		},
	]) {
		const rejected = await client.callTool({
			name: "delete_item",
			arguments: {
				itemUid: "marker",
				revision,
				force,
			},
		});
		expect(rejected.isError).toBe(true);
		expect(await readItemFn("owner")).toEqual(before);
		expect((await Effect.runPromise(repository.readProjectFx(projectId)))?.revision).toBe(
			created.revision,
		);
	}

	const deleted = await client.callTool({
		name: "delete_item",
		arguments: {
			itemUid: "marker",
			revision: created.revision,
			force: true,
		},
	});
	expect(deleted.isError).not.toBe(true);
	const after = await readItemFn("owner");
	expect(after.revision).toBeGreaterThan(created.revision);
	expect(after.item).toEqual({
		...owner,
		lifetime: {
			...owner.lifetime,
			rules: [],
		},
		interval: {
			...owner.interval,
			rules: [
				owner.interval.rules[0],
			],
		},
	});
	const missing = await client.callTool({
		name: "item_json",
		arguments: {
			itemUid: "marker",
		},
	});
	expect(missing.isError).toBe(true);
	expect((await readItemFn("keep")).item).toEqual(keep);
});
