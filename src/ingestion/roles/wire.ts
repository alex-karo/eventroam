import { atPath, proposalGroups, record, setPath } from "../groups";
import type { Role } from "./invoke";

function omitNull(value: unknown, keys: readonly string[]) {
  const fields = record(value);
  for (const key of keys) {
    if (fields?.[key] === null) {
      delete fields[key];
    }
  }
}

function omitNullInItems(items: unknown, keys: readonly string[]) {
  if (Array.isArray(items)) {
    for (const item of items) {
      omitNull(item, keys);
    }
  }
}

/** Restore optional fields in the known role transport contracts. */
export function normalizeRoleWire(role: Role, raw: unknown): unknown {
  const input = record(raw);
  if (
    !input ||
    role === "location" ||
    role === "reader" ||
    role === "research"
  ) {
    return raw;
  }
  const value = structuredClone(input);
  if (role === "general") {
    omitNull(value, ["festivalCountries", "currentAnnouncementOutcome"]);
    omitNullInItems(value.unresolved, ["editionKey", "field"]);
  }
  for (const { owner, rawPath, field } of proposalGroups) {
    if (owner !== role) {
      continue;
    }
    const decision = atPath(value, rawPath);
    if (decision === null) {
      setPath(value, rawPath, undefined);
      continue;
    }
    omitNull(decision, ["sourceIds"]);
    if (field === "classification") {
      omitNull(decision, ["reuseFrom"]);
    }
  }
  if (role === "tickets") {
    const tickets = record(atPath(value, "currentOrNextEdition.tickets.value"));
    omitNull(tickets?.basePrice, ["qualification"]);
    omitNullInItems(tickets?.variants, [
      "amount",
      "currency",
      "terms",
      "availability",
    ]);
  }
  return value;
}
