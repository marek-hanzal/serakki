import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { CoreGameConfig } from "~/game-config/type/CoreGameConfig";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { RuleSchema } from "~/rule/schema/RuleSchema";

const readRuleFn = ({ hint, ...rule }: RuleSchema.Type): CoreGameConfig.Rule => ({
	...rule,
	hasHint: hint !== undefined,
});

/** The iterative projection preserves authored witness order without a recursion-depth limit. */
const readConditionNodeFn = (root: ConditionSchema.Node): CoreGameConfig.Node => {
	if (root.type !== "group") return readRuleFn(root);
	const output: CoreGameConfig.Group = {
		type: "group",
		uid: root.uid,
		operator: root.operator,
		not: root.not,
		children: [],
	};
	const pending = [
		{
			source: root,
			target: output,
		},
	];
	for (const { source, target } of pending)
		for (const child of source.children) {
			if (child.type !== "group") {
				target.children.push(readRuleFn(child));
				continue;
			}
			const group: CoreGameConfig.Group = {
				type: "group",
				uid: child.uid,
				operator: child.operator,
				not: child.not,
				children: [],
			};
			target.children.push(group);
			pending.push({
				source: child,
				target: group,
			});
		}
	return output;
};

/** Preparation crosses the native boundary once; only numeric gameplay and closed tags are encoded. */
export const readCoreGameConfigFn = (config: GameConfig): CoreGameConfig => ({
	counters: config.counters.map(({ uid }) => ({
		uid,
	})),
	groups: config.groups.map(({ uid }) => ({
		uid,
	})),
	start: config.start,
	items: Object.fromEntries(
		Array.from(config.itemById, ([key, item]) => [
			key,
			{
				uid: item.uid,
				ui: item.ui,
				trigger: item.trigger,
				artwork: {
					materialUid: item.artwork.materialUid,
					alternatives: item.artwork.alternatives,
				},
				groups: item.groups,
				counters: item.counters,
				conditions: item.conditions.map(({ uid, root }) => ({
					uid,
					root: readConditionNodeFn(root),
				})),
				production:
					item.production === undefined
						? undefined
						: {
								lines: item.production.lines.map(
									({
										title: _title,
										description: _description,
										artwork: _artwork,
										ui: _ui,
										...line
									}) => line,
								),
							},
				interval: item.interval,
				interactions: item.interactions,
			} satisfies CoreGameConfig.Item,
		]),
	),
	spaces: config.spaces.map(({ uid, width, height, mask, board, atmosphereUid }) => ({
		uid,
		width,
		height,
		mask,
		board,
		atmosphereUid,
	})),
	atmospheres: config.atmospheres.map(({ uid, lighting }) => ({
		uid,
		lighting: {
			phases: lighting.phases.map(({ uid, timeOfDayMs }) => ({
				uid,
				timeOfDayMs,
			})),
		},
	})),
	music:
		config.music === undefined
			? undefined
			: {
					defaultPlaylistUid: config.music.defaultPlaylistUid,
					playlists: Object.fromEntries(
						Object.keys(config.music.playlists).map((uid) => [
							uid,
							{},
						]),
					),
				},
});
