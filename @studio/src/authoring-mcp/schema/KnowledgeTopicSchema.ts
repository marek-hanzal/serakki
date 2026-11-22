import { z } from "zod";
import { KnowledgeCatalog } from "~studio/authoring-mcp/constant/KnowledgeCatalog";

export const KnowledgeTopicSchema = z.enum(KnowledgeCatalog.map(({ topic }) => topic));
