import { createFileRoute } from "@tanstack/react-router";
import { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

const AudioTypeSchema = ResourceTypeSchema.extract([
	"music",
	"sfx",
]);

export const Route = createFileRoute("/_app/studio/$projectId/audio/$audioType")({
	params: {
		parse: ({ audioType }) => ({
			audioType: AudioTypeSchema.parse(audioType),
		}),
		stringify: ({ audioType }) => ({
			audioType,
		}),
	},
});
