import { z } from "zod";

export const ProjectDataRevisionSchema = z.number().int().nonnegative();
