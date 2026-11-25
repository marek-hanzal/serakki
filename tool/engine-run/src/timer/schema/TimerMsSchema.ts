import { z } from "zod";

/** A positive delay accepted by a Node timer without overflow. */
export const TimerMsSchema = z.int().positive().max(2_147_483_647);
