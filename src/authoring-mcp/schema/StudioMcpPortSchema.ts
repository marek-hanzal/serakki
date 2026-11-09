import { z } from "zod";

export const StudioMcpPortSchema = z.number().int().min(1).max(65_535);
