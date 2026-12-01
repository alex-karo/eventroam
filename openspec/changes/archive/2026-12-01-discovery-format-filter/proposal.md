# Proposal

## Why

People can choose a festival by its topic or music genre. They also need to know which festivals take place outdoors, indoors, or in both settings.

## What Changes

- Add a Format filter to More.
- Store the format selection in the discovery URL.

## Requirements

- People can select one or more festival formats in More.
- The format selection can be combined with the other discovery filters and shared by URL.

## Acceptance criteria

- More offers Open-air, Indoor, and Mixed indoor/outdoor.
- Selecting Open-air and Indoor includes editions with either format. Other active filters still apply to the same edition.
- Opening the filter URL shows the same results and the same selected formats. Clearing the format selection includes editions without an assigned format again.

## Impact

The discovery page and its JSON response use existing edition formats. The URL gains an optional format filter.
