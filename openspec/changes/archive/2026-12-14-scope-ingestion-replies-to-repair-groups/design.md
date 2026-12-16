# Design

## TL;DR

The role receives its original messages and a request for specific groups. Its reply contains one entry for each requested group. The workflow reads each entry once and applies it to the saved working reply. The existing validators check the result and its dependencies.

## Contracts

Proposed reply shape. Reuse the value and check definitions from the role contracts.

```ts
type RepairReply = {
  groups: Record<ProposalGroup["path"], {
    proposal: unknown | null;
    finding: Omit<CheckFinding, "check"> | null;
    questions: string[];
  } | { proposal: LocationSlot | null }>;
};
```

The request defines the allowed paths. The proposal uses the normal group value. A null proposal withdraws the proposed change. A withdrawal needs a reason in the finding or a question. Location uses its existing keep actions and location questions in its proposal.

## Key decisions

- Keep the specialist's original messages and supporting passages. Use a scoped schema for the reply. The correction has no tools.
- Use the path and Edition binding from the request to apply a proposal, a finding, and its questions. Preserve the existing report format.
- Check the reply boundary before merge. Reuse the existing role validators and Decider for the merged result. Keep Event identity, Edition bindings, and date and status dependencies.
- Keep the current settlement and repeat rules, including safe partial results. Use the existing attempt limit for each group.

## Risks and validation

Check a partial correction, an unexpected group, a supported withdrawal, unknown evidence, and a date and status correction. Check the actual model request and structured reply with the transport fixture.
