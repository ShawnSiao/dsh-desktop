# Fabric Stage A Contract Slice

English | [中文](stage-a-contract-slice.zh.md)

Status: Proposal for maintainer review. This document defines the smallest implementation-ready slice for Stage A. It does not publish a schema, runtime, SDK, Adapter, compatibility result, or loadable plugin.

## 1. Problem

The architecture names the Stage A ingredients, but their ownership and acceptance boundary are spread across RFC 0001 and the compatibility-layer draft. Starting implementation from those descriptions alone would leave several incompatible choices to whichever reference code lands first.

Stage A needs one reviewable contract slice before executable files appear. The slice must name its artifacts, deterministic behavior, failure vocabulary, fixtures, drift controls, and stop conditions while preserving the Draft boundary.

## 2. Scope decision

Stage A is static and side-effect free. It may parse bounded local JSON, validate it against bundled schemas, inspect an already-resolved package directory, negotiate declared capability versions, and emit deterministic JSON results. It never:

- imports or executes a plugin entrypoint;
- runs package lifecycle scripts or installs dependencies;
- retrieves schemas, registries, or policy over the network;
- grants a permission or claims sandbox enforcement;
- imports DSH, Cordis, Desktop, or an Adapter package;
- creates a Fabric package entrypoint before the schemas and reference boundary are reviewed.

Authorization, activation, lifecycle ownership, events, and a real DSH Adapter begin in Stage B or later.

## 3. Exact artifact inventory

The first implementation pull request should add only the following normative families. Paths are relative to `dsh-community-fabric/`.

| Family | Exact path | Role |
| --- | --- | --- |
| Plugin manifest | `schema/v0.1/dsh-plugin.schema.json` | Validates package-root `dsh-plugin.json`. |
| Host Descriptor | `schema/v0.1/host-descriptor.schema.json` | Describes one Host integration's statically supported API and capabilities. |
| Capability Registry | `schema/v0.1/capability-registry.schema.json` | Validates the bundled registry of canonical capability contracts. |
| Event Registry | `schema/v0.1/event-registry.schema.json` | Reserves the registry shape without enabling event delivery in Stage A. |
| Negotiation result | `schema/v0.1/negotiation-result.schema.json` | Validates deterministic compatibility output. |
| Capability data | `registry/v0.1/capabilities.json` | Contains only contracts approved for experimental v0.1. |
| Event data | `registry/v0.1/events.json` | Remains empty until the immutable event contract is accepted. |
| Reason codes | `registry/v0.1/negotiation-reasons.json` | Defines stable machine codes and default English diagnostics. |
| Generated types | `contract/generated/v0.1/*.ts` | Derived TypeScript types; never hand-edited. |
| Fixtures | `fixtures/stage-a/{valid,invalid,negotiation,packages}/**` | Pins structural and behavioral examples. |
| Pure implementation | `src/stage-a/{validate,negotiate,inspect-package}.ts` | Contains no Host, DSH, Cordis, Electron, or network dependency. |
| Headless tests | `tests/stage-a/*.spec.ts` | Runs validation, fixture, negotiation, and inspection matrices. |

This inventory does not authorize those files yet. It prevents later review from silently expanding Stage A into a Broker, loader, or SDK.

## 4. Schema and version rules

### 4.1 Canonical identifiers

Every schema has an immutable canonical `$id`. The suffixes are fixed by this slice:

```text
/schema/v0.1/dsh-plugin.schema.json
/schema/v0.1/host-descriptor.schema.json
/schema/v0.1/capability-registry.schema.json
/schema/v0.1/event-registry.schema.json
/schema/v0.1/negotiation-result.schema.json
```

Governance must select the community-owned HTTPS origin before implementation. Fixtures and validators must not ship with `example.invalid`, a personal domain, a repository raw URL, or a mutable branch URL as the canonical identifier.

The validator recognizes only bundled identifiers. An unknown `$schema` fails locally and never causes a network fetch.

### 4.2 Distinct version axes

- `version` is the plugin or Host product SemVer.
- `$schema` selects the exact document structure and validation rules.
- `manifestVersion` or `descriptorVersion`, if retained, must equal the version selected by `$schema`; it is not independently negotiated.
- `apiVersion` is a SemVer range requested by a plugin. `apiVersions` is the exact set implemented by a Host Descriptor.
- Capability and event contract versions remain separate fields. Stage A cannot assume whether they follow the API version until RFC 0001 open question 5 is decided.
- Registry entries include immutable schema hashes. A changed hash requires a new contract version or an approved erratum record.

All SemVer inputs use one library and one documented prerelease policy. Loose ranges, coercion, and product-version comparisons are rejected.

### 4.3 Closed documents

Normative objects default to rejecting unknown properties. Extension fields are accepted only in the reviewed `x-<organization>.*` namespace and only where the schema explicitly permits them. Unsupported reserved declarations such as `provides` and `requires.services` fail validation rather than surviving as inert data.

Entrypoint paths use forward slashes, are relative to the package root, cannot be absolute, cannot contain a parent traversal, and cannot resolve through a symlink outside the inspected package.

## 5. Pure negotiation contract

The Stage A negotiator accepts four already-validated values:

```text
Plugin manifest
Host Descriptor
Capability Registry
Negotiation options containing only the supported experimental API set
```

It returns a value conforming to `negotiation-result.schema.json`. It does not read files, consult user grants, instantiate services, or execute code.

The algorithm is ordered:

1. Select the highest Host API version that satisfies the plugin `apiVersion` range.
2. Resolve every declared capability ID against the bundled registry.
3. Intersect required capability ranges with exact Host implementations.
4. Mark a missing or incompatible required capability as incompatible.
5. Record a missing or incompatible optional capability as deterministic degradation.
6. Sort all capability decisions by canonical ID and all reasons by code, capability ID, then declared range.

The result has one of two outcomes:

- `compatible`: all required capabilities match; optional degradations may remain.
- `incompatible`: the API range or at least one required declaration cannot be satisfied.

`compatible` does not mean authorized, activated, tested, secure, or endorsed.

## 6. Canonical reason codes

The first registry must define these codes exactly:

| Code | Meaning | Outcome effect |
| --- | --- | --- |
| `schema.unsupported` | A document selects an unbundled schema. | Validation failure |
| `schema.invalid` | A document violates its selected schema. | Validation failure |
| `api.no-match` | No Host API version satisfies the plugin range. | Incompatible |
| `capability.unknown` | A standard capability ID is absent from the bundled registry. | Validation failure |
| `capability.required-missing` | The Host does not implement a required capability. | Incompatible |
| `capability.required-version-mismatch` | The Host implementation does not satisfy a required range. | Incompatible |
| `capability.optional-missing` | The Host does not implement an optional capability. | Compatible degradation |
| `capability.optional-version-mismatch` | The Host implementation does not satisfy an optional range. | Compatible degradation |
| `package.manifest-missing` | The package root has no `dsh-plugin.json`. | Inspection failure |
| `package.manifest-dynamic` | The package relies on executable or generated manifest code. | Inspection failure |
| `package.entrypoint-escape` | An entrypoint resolves outside the package root. | Inspection failure |
| `package.entrypoint-missing` | A declared entrypoint is absent. | Inspection failure |
| `package.forbidden-runtime-dependency` | The Fabric entrypoint depends on DSH, Cordis, Desktop, or Adapter runtime packages. | Inspection failure |

Human diagnostics are localizable presentation. Tests assert the code and structured fields, not English message text.

## 7. Minimum fixture matrix

Each row is a named committed fixture and a headless assertion.

| Fixture | Expected result |
| --- | --- |
| `valid/minimal-plugin.json` | Minimal manifest passes. |
| `valid/minimal-host.json` | Minimal Host Descriptor passes. |
| `invalid/unknown-schema.json` | `schema.unsupported`. |
| `invalid/dynamic-manifest-package/` | `package.manifest-dynamic`. |
| `invalid/unknown-standard-capability.json` | `capability.unknown`. |
| `invalid/reserved-provides.json` | Schema rejection while service composition is deferred. |
| `invalid/entrypoint-parent-traversal.json` | `package.entrypoint-escape`. |
| `negotiation/api-no-match.json` | Incompatible with `api.no-match`. |
| `negotiation/required-missing.json` | Incompatible with `capability.required-missing`. |
| `negotiation/required-version-mismatch.json` | Incompatible with the required mismatch code. |
| `negotiation/optional-missing.json` | Compatible with one degradation. |
| `negotiation/order-independent.json` | Permuted input produces byte-equivalent canonical output. |
| `packages/portable-entrypoint/` | Static inspection passes without execution. |
| `packages/forbidden-dsh-import/` | Forbidden runtime dependency is reported. |

Every invalid fixture asserts one primary reason code and may assert ordered secondary details. Adding a normative rule requires at least one valid or invalid fixture in the same change.

## 8. Package inspection and lint boundary

Inspection is performed on an existing local package directory. It may read `package.json`, `dsh-plugin.json`, declared entrypoints, lockfile metadata supplied by the caller, and static import declarations. It must not install, build, import, or evaluate the package.

The first rules are:

- exactly one package-root `dsh-plugin.json` is authoritative;
- manifest and entrypoint files are regular files inside the package root after real-path resolution;
- declared Host entrypoint module format matches the accepted Node.js boundary;
- runtime dependencies and static entrypoint imports do not include DSH, Cordis, Desktop, Broker, or Adapter packages;
- an entrypoint exists for every executable face declared by the accepted v0.1 schema;
- undeclared executable faces are reported, not inferred;
- package scripts are listed as inspection evidence but never executed.

Lint findings prove supported-contract conformance only. They do not prove that trusted JavaScript cannot bypass the contract at runtime.

## 9. Generated-type drift control

JSON Schema is the source of truth. Generated TypeScript files carry a header containing the generator version, schema `$id`, and source hash.

The future package scripts must expose:

```text
generate:contracts  regenerate contract/generated/v0.1 from bundled schemas
check:contracts     regenerate in a temporary directory and require byte equality
test:stage-a        run every fixture and pure behavior test headlessly
```

`check:contracts` fails on a dirty generated file, stale hash, missing output, unexpected output, or nondeterministic ordering. CI runs generation under the pinned root Yarn and Node.js versions. Reviews change schemas, fixtures, generated types, and reason registries together.

## 10. Implementation gates

Executable Stage A work starts only after maintainers record decisions for:

1. the community-owned canonical schema origin;
2. plugin ID namespace ownership and collision policy;
3. the supported Node.js version, module format, and entrypoint-loading boundary;
4. capability versioning during experimental v0;
5. the final manifest nesting for requirements, permissions, subscriptions, and contributions;
6. the minimum initial capability registry entries;
7. ownership and change control for reason codes and registry entries.

The first implementation pull request is accepted only when:

- every artifact in section 3 that belongs to Stage A exists and no loadable package entrypoint is declared;
- all schemas use the approved canonical origin and are resolved offline;
- all fixtures in section 7 pass on Windows, macOS, and Linux headless CI;
- negotiation output is deterministic and contains no grant or activation claim;
- package inspection executes no plugin or package script;
- generated files pass the byte-equality drift gate;
- `dsh-community-fabric` remains private until the reviewed publication criteria are separately satisfied.

## 11. Review request

Maintainers can review this slice independently of implementation by answering three questions:

1. Is the Stage A artifact inventory complete but still static?
2. Are any reason codes or fixtures underspecified for deterministic cross-tool behavior?
3. Which seven implementation-gate decisions are accepted, rejected, or assigned to a follow-up RFC?

A reviewed answer is the prerequisite for schema implementation. Silence or merged prose alone is not treated as acceptance of the unresolved governance choices.
