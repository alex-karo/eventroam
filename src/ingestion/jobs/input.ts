import { z } from "zod";
import { addJobNoteSchema, ingestionTargetSchema } from "../invocation";

const storedDryRun = z.literal([0, 1]);

/** Used at queue dispatch and again inside the attempt write transaction. */
export function jobWorkflowInput(row: {
  mode: string;
  input: string;
  dry_run: number;
}) {
  const input = JSON.parse(row.input);
  const target = ingestionTargetSchema.parse(
    row.mode === "add" && input && typeof input === "object"
      ? { ...addJobNoteSchema.parse(input), mode: row.mode }
      : { mode: row.mode, input },
  );
  return {
    ...target,
    dryRun: storedDryRun.parse(row.dry_run) === 1,
    republish: false,
  };
}
