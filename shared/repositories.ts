import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const draft = z.object({ id: z.string().uuid(), url: z.string(), path: z.string(), publicKey: z.string(), fingerprint: z.string(), status: z.enum(["pending", "connected"]) });
export const listRpc = defineRpc({ name: "repositories.list", input: z.object({}), output: z.object({ items: z.array(draft) }) });
export const prepareRpc = defineRpc({ name: "repositories.prepare", input: z.object({ url: z.string().min(1).max(500) }), output: draft });
export const connectRpc = defineRpc({ name: "repositories.connect", input: z.object({ id: z.string().uuid(), fingerprint: z.string().min(1) }), output: draft });
