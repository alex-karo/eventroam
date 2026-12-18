# Proposal

## Why

Eventroam has outdated libraries and known vulnerabilities in its lockfile. Updates must keep existing catalog and Studio data usable.

## What Changes

- Update the runtime, package manager, and libraries to compatible stable releases, including major releases.
- Resolve known vulnerable dependencies where compatible fixes are available.
- Check the public sites, Studio, and backup and restore with the updated runtime.

## Requirements

- Development, CI, and containers use the same pinned runtime and dependency versions.
- Both public catalogs and Studio retain their accepted behavior with the updated libraries.
- Studio can read data written by the previous runtime. Backup and restore retain that data.

## Acceptance criteria

- A frozen dependency install, type checks, application tests, and both container builds pass.
- The public site smoke and browser tests pass for both catalogs.
- Studio reads saved data from the previous runtime. Backup and restore checks pass on test data.
- A new dependency audit confirms the fixes and identifies remaining vulnerabilities with their causes.

## Impact

The change affects the web application, Studio, database drivers, development tools, and CI. Verification uses temporary test data.
