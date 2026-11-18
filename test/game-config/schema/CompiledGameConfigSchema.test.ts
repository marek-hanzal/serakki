import { expect, it } from "vitest";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { serializeCompiledGameConfigFn } from "~/game-config/fn/serializeCompiledGameConfigFn";
import { CompiledGameConfigSchema } from "~/game-config/schema/CompiledGameConfigSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

it("refuses forged compiled geometry before an engine can traverse its spans or cut a masked corner", () => {
	const authored = GameConfigSchema.parse({
		groups: [],
		counters: [],
		materials: [],
		cursors: {},
		meta: {
			id: "compiled-topology",
			title: "Topology",
			defaultSpaceSize: {
				width: 3,
				height: 3,
			},
		},
		resources: {
			hero: 1,
		},
		atmospheres: [
			{
				uid: 2,
				title: "Day",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			},
		],
		spaces: [
			{
				uid: 3,
				title: "Board",
				atmosphereUid: 2,
				width: 3,
				height: 3,
				mask: [
					{
						x: 1,
						y: 0,
					},
				],
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: 3,
			initialSpaceUids: [
				3,
			],
		},
		items: {},
	});
	const compiled = CompiledGameConfigSchema.parse(compileGameConfigFn(authored));
	const prepared = prepareGameConfigFn(compiled, "compiled");
	expect(serializeCompiledGameConfigFn(prepared)).toEqual(compiled);
	expect(serializeGameConfigFn(prepared)).toEqual(authored);
	expect(GameConfigSchema.safeParse(compiled).success).toBe(false);

	const outOfRange = structuredClone(compiled);
	outOfRange.spaces[0].topology.offsets[1] = 32768;
	expect(CompiledGameConfigSchema.safeParse(outOfRange).success).toBe(false);

	const throughWall = structuredClone(compiled);
	throughWall.spaces[0].topology.edges.splice(0, 3, 4, 1, 3);
	expect(CompiledGameConfigSchema.safeParse(throughWall).success).toBe(false);

	const reordered = structuredClone(compiled);
	reordered.spaces[0].topology.cells.reverse();
	expect(CompiledGameConfigSchema.safeParse(reordered).success).toBe(false);
});
