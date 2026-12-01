import { bindSelectedEvidence } from "../../evidence/contracts";
import { segmentPage } from "../../evidence/segments";
import { invokeRole, type RoleExecution } from "../invoke";
import { validateSchema } from "../validation";
import { readerSelectionSchema, type ReaderSelectionOutput } from "./contracts";
import { READER_PROMPT_VERSION, readerInstructions } from "./prompt";

type ReaderOptions = Omit<
  Parameters<typeof invokeRole>[0],
  | "role"
  | "version"
  | "instructions"
  | "schema"
  | "cacheInstructions"
  | "validateReply"
  | "input"
> & {
  input: {
    assignment: { homeScope?: string; [key: string]: unknown };
    source: { id: string; finalUrl: string; markdown?: undefined };
    page: string;
  };
  inputLimits?: {
    pageInputCharacters: number;
    inputReserveCharacters: number;
  };
  reserveCall?: () => boolean;
};

type BoundEvidence = ReturnType<typeof bindSelectedEvidence>;
type ReaderExecution<T> = RoleExecution<T> & { bound: BoundEvidence | null };
export type ReadSource = (
  options: ReaderOptions,
) => Promise<ReaderExecution<Omit<ReaderSelectionOutput, "evidence">>>;

const oversized =
  "Whole page exceeds Reader input limit; no page portion was processed";

function readerInputLimit(limits: ReaderOptions["inputLimits"]) {
  return limits
    ? limits.pageInputCharacters - limits.inputReserveCharacters
    : Infinity;
}

function skippedReader(
  model: string,
  skipReason: string,
): ReaderExecution<never> {
  return {
    status: "not_run",
    modelResponse: null,
    errors: [],
    model,
    promptVersion: READER_PROMPT_VERSION,
    durationMs: 0,
    skipReason,
    bound: null,
  };
}

export async function readSource(options: ReaderOptions) {
  const { source, page } = options.input;
  const limit = readerInputLimit(options.inputLimits);
  if (page.length > limit) {
    return skippedReader(options.config.model, oversized);
  }

  const { numbered, spans } = segmentPage(page);
  const input = { ...options.input, page: numbered };
  if (numbered.length > limit || JSON.stringify(input).length > limit) {
    return skippedReader(options.config.model, oversized);
  }
  if (options.reserveCall?.() === false) {
    return skippedReader(
      options.config.model,
      "The Reader call limit or run deadline left the whole page unprocessed",
    );
  }
  const execution = await invokeRole({
    ...options,
    input,
    config: { ...options.config, reasoningEffort: "medium" },
    role: "reader",
    version: READER_PROMPT_VERSION,
    instructions:
      options.input.assignment.homeScope === "it"
        ? readerInstructions +
          "\nFor conferences keep programme track headings, talk languages, venue days, remote participation and the coverage of each pass. Bind table headers, buyer tier and applicable price dates to each ticket passage. Use description or identity for attendance and talk-language evidence."
        : readerInstructions,
    cacheInstructions: true,
    schema: readerSelectionSchema,
    validateReply: (reply) =>
      validateSchema(
        readerSelectionSchema,
        reply,
        "reader",
        "Fix the listed fields. Return a complete result for the same numbered page. Keep each valid segment selection with its topics and context.",
      ),
  });
  return {
    ...execution,
    bound: execution.output
      ? bindSelectedEvidence(
          source.id,
          page,
          execution.output,
          source.finalUrl,
          spans,
        )
      : null,
  };
}
