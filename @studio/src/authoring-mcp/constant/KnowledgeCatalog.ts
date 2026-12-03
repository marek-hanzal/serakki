import knowledgeOverview from "../../../../docs/mcp/overview.md?raw";
import knowledgeAuthoringProject from "../../../../docs/mcp/authoring-project.md?raw";
import knowledgeAuthoringItems from "../../../../docs/mcp/authoring-items.md?raw";
import knowledgeAuthoringLogic from "../../../../docs/mcp/authoring-logic.md?raw";
import knowledgeAuthoringSpaces from "../../../../docs/mcp/authoring-spaces.md?raw";
import knowledgeAuthoringAtmospheres from "../../../../docs/mcp/authoring-atmospheres.md?raw";
import knowledgeAuthoringResources from "../../../../docs/mcp/authoring-resources.md?raw";
import knowledgeAuthoringTranslations from "../../../../docs/mcp/authoring-translations.md?raw";
import knowledgeGameplayModel from "../../../../docs/mcp/gameplay-model.md?raw";
import knowledgeGameplaySpaces from "../../../../docs/mcp/gameplay-spaces.md?raw";
import knowledgeGameplayLines from "../../../../docs/mcp/gameplay-lines.md?raw";
import knowledgeGameplayInteractions from "../../../../docs/mcp/gameplay-interactions.md?raw";
import knowledgeGameplayRules from "../../../../docs/mcp/gameplay-rules.md?raw";
import knowledgeGameplayOutcomes from "../../../../docs/mcp/gameplay-outcomes.md?raw";
import knowledgePatterns from "../../../../docs/mcp/patterns.md?raw";
import knowledgeBoard from "../../../../docs/mcp/board.md?raw";

/** One catalogue owns the topic IDs and bundled sources. Every topic except the overview has a `description`, its line in the overview index. */
export const KnowledgeCatalog = [
	{
		topic: "overview",
		text: knowledgeOverview,
	},
	{
		topic: "authoring-project",
		description:
			"Project metadata, audio playlists, new-Space defaults, validation and external-file Refresh.",
		text: knowledgeAuthoringProject,
	},
	{
		topic: "authoring-items",
		description: "Create and edit Items, create a new Item end to end, and deletion.",
		text: knowledgeAuthoringItems,
	},
	{
		topic: "authoring-logic",
		description: "Counters, Conditions, selectors and atomic consumer bindings.",
		text: knowledgeAuthoringLogic,
	},
	{
		topic: "authoring-spaces",
		description:
			"Resize a Space, edit its playable mask and initial placements, and set the starting Space.",
		text: knowledgeAuthoringSpaces,
	},
	{
		topic: "authoring-atmospheres",
		description:
			"Atmosphere discovery, lighting definitions, Space assignment and guarded deletion.",
		text: knowledgeAuthoringAtmospheres,
	},
	{
		topic: "authoring-resources",
		description: "Artwork import and generation, Materials and resource deletion.",
		text: knowledgeAuthoringResources,
	},
	{
		topic: "authoring-translations",
		description:
			"Export translations, patch missing entries, import complete languages and delete translations.",
		text: knowledgeAuthoringTranslations,
	},
	{
		topic: "gameplay-model",
		description:
			"Shared engine vocabulary, world time, Item definitions versus live instances, artwork and lighting.",
		text: knowledgeGameplayModel,
	},
	{
		topic: "gameplay-spaces",
		description:
			"Space geometry, initial rooms and portable containers with separate Item/player routes.",
		text: knowledgeGameplaySpaces,
	},
	{
		topic: "gameplay-lines",
		description: "Line inputs, immediate Production starts, paid Jobs and Intervals.",
		text: knowledgeGameplayLines,
	},
	{
		topic: "gameplay-interactions",
		description:
			"Directional interaction ownership, rollback and a complete tool replacement recipe.",
		text: knowledgeGameplayInteractions,
	},
	{
		topic: "gameplay-rules",
		description:
			"Queries, local gates, fixed Production durations and named Condition recipes.",
		text: knowledgeGameplayRules,
	},
	{
		topic: "gameplay-outcomes",
		description:
			"Placement, movement, removal, playlists, physical markers, Atmospheres and targeted Drop.",
		text: knowledgeGameplayOutcomes,
	},
	{
		topic: "patterns",
		description: "Combined system designs and gameplay patterns.",
		text: knowledgePatterns,
	},
	{
		topic: "board",
		description: "Live Board admission, commands, runtime reads and typed proof recipes.",
		text: knowledgeBoard,
	},
] as const;
