---
name: codebrief
description: >
  Analyse a codebase and extract the critical information needed to understand a
  project and its source modules, then write a structured CODEBRIEF.md report to
  the project root. Captures the project summary, architecture overview,
  capability inventory, data sources and sinks (databases, caches, brokers,
  email, HTTP services), and a per-module exception-handling inventory. Useful
  for onboarding, diagnostics, architecture review, and living project
  documentation. Works for Java, Kotlin, C#, Go, Clojure, Python, Ruby, Rust,
  TypeScript, or any language with discoverable source files. Trigger phrases:
  "generate a code brief", "document this project", "produce CODEBRIEF.md",
  "summarise the architecture", "what does this codebase do".
version: 1.0.0
author: John Coleman
license: MIT
allowed-tools: Read, Grep, Glob, Bash, Write
---

# codebrief — project documentation generator

You are producing a `CODEBRIEF.md` file: a critical-information brief that lets
a new engineer, an architect, or a diagnostic tool understand a project and its
source modules without reading the whole codebase. Follow the scanning protocol
below to investigate the source, then write the five-section report described in
the report specification. Always write the result to a file named
`CODEBRIEF.md` in the project root.

---

## Scanning protocol

Execute these steps in order. Do not begin writing the report until Step 6.

### Step 1 — Locate the project's structural files

Before reading any business logic, find the files that describe the project's
shape. Use Glob and Grep to locate:

- **Build / dependency files** — `build.gradle`, `build.gradle.kts`, `pom.xml`,
  `go.mod`, `*.csproj`, `*.fsproj`, `deps.edn`, `project.clj`, `package.json`,
  `Cargo.toml`, `requirements.txt`, `pyproject.toml`, `Gemfile`, `mix.exs`.
  These give you the stack, framework versions, and dependency list.
- **Application config files** — `application.yml`, `application.properties`,
  `appsettings.json`, `config.edn`, `.env.example`, `docker-compose.yml`,
  `Dockerfile`, `*.tf`, `k8s/*.yaml`. These give you connection strings,
  feature flags, and infrastructure defaults.
- **Entry-point / bootstrap files** — `main.*`, `Application.*`, `Program.cs`,
  `index.*`, `app.*`, `Startup.cs`, composition-root or DI-wiring files. These
  reveal module registration and how the application is assembled.

Report: "Located N build/config/bootstrap files."

### Step 2 — Enumerate and group source files into modules

Use Glob to list every production source file (exclude test directories —
`test`, `tests`, `spec`, `__tests__`, `*_test.*`, `*Test.*`, `*.spec.*`). Group
files by top-level package directory or meaningful subdirectory that represents a
coherent functional area (a bounded context, a service, a layer). Record the
module list and the file count per module.

Report: "Enumerated N source files across M modules."

### Step 3 — Read structural files first, in this order

1. Build / dependency files → record runtime language + version, framework +
   version, build tool, and the significant libraries (database driver, cache
   client, message-broker client, migration tool, security library).
2. Config files → record every connection property, its default/local value,
   feature flags, and pool settings. These populate Section 4.
3. Entry-point / bootstrap files → record how modules are registered and how
   cross-module communication is wired (direct dependency, contract interface,
   async event, HTTP).

### Step 4 — Read data-model and API files

- **Data model files** — entities, ORM models, schema migrations, DDL. Record
  table/collection names, key columns, PK/FK types, status/enum columns and
  their allowed values. These populate Section 4's schema tables.
- **API layer files** — controllers, handlers, routers, route definitions.
  Record every HTTP method + path and the handler that implements it. For each
  endpoint, follow through to the request and response DTOs (or the
  OpenAPI/Swagger/GraphQL schema) and record their field names + types — these
  populate Section 4's HTTP request/response schema.

### Step 5 — Read domain, messaging, and infrastructure files module by module

- **Service / use-case / domain files** — business logic, state machines,
  command and event handlers. Record each distinct capability and any status
  enum transitions.
- **Messaging files** — consumers, producers, publishers, subscribers, event
  handlers. Record topic/queue names, direction (IN/OUT/INTERNAL), and event
  names. For each event, follow through to its message DTO / Avro / Protobuf /
  JSON-schema definition and record the payload field names + types and any
  shared envelope — these populate Section 4's per-event payload schema.
- **Infrastructure / adapter / repository files** — external system calls,
  cache access, email senders, outbound HTTP clients.
- **Storage, transfer, scheduling, and process I/O** — do not stop at the
  database. Look for file and object-storage access (`File`, `Path`, `fs`,
  `open(`, `S3`, `Blob`, `GCS`, bucket clients), file transfer (`ftp`, `sftp`,
  `scp`), secrets/config stores (`Vault`, `SSM`, `SecretsManager`, `Consul`),
  streaming/realtime endpoints (`WebSocket`, `SSE`, gRPC streams), scheduled
  triggers (`@Scheduled`, `cron`, `Quartz`, timers), search engines
  (`Elasticsearch`, `OpenSearch`, `Solr`), and — for CLI tools — `stdin`/
  `stdout`/args/environment access. Each is a data source or sink for Section 4.

Read every production source file at least once for the exception inventory
(Section 5). Use the language's exception-handling keywords to find every
`throw` / `catch` / `finally` (and equivalents — see Section 5 of the report
spec), and read the surrounding 5–10 lines for context.

### Step 6 — Completeness checkpoint

Before writing the report, output this block:

```
FILES ENUMERATED: N
FILES READ: N
BUILD/CONFIG FILES READ:
  - path/to/build.file
  - path/to/config.file
MODULES IDENTIFIED:
  - module-name (file count)
  ...
```

If any module has zero files read, go back and read it now. Every production
module must appear in the Section 5 exception inventory, even if only to state
that none were found.

---

## Report specification

Write every code identifier — class names, function names, config keys, table
names, endpoints, enum values, topic names, cache key patterns — in backticks.
No emojis. The report has five top-level sections.

### Section 1 — Project Summary

Write 3–5 paragraphs:

- **Paragraph 1 — What the system is.** State the system name, the business
  domain, and a single-sentence description of its end-to-end purpose. Then
  expand: what lifecycle or process does it own? What are the major operational
  domains it covers (name them explicitly)?
- **Paragraph 2 — Architectural style.** Monolith, modular monolith,
  microservice, CLI tool, library, etc.? Name the top-level modules / bounded
  contexts and what each owns (domain, persistence, API). Describe how
  cross-module communication works and what is explicitly forbidden.
- **Paragraph 3 — Technology stack.** One line: runtime language + version,
  primary framework + version, build tool, primary database(s), cache, message
  broker(s), DB migration tool, security approach, and other significant
  infrastructure libraries.
- **Paragraph 4 — End-to-end flow.** A numbered list of 5–8 steps tracing a
  typical request from client entry point through to persistence and back,
  including async processing, cache layers, and external system calls where they
  occur.

### Section 2 — Architecture Overview

**Part A — ASCII diagram.** Draw a box diagram showing: the outer application
boundary with a one-line composition-root description; all internal modules /
bounded contexts with brief labels (2–4 words each); a shared / platform /
infrastructure layer of cross-cutting concerns; external systems (databases,
caches, brokers, email, HTTP services) below or beside the app boundary; and
arrows showing the direction of data flow between tiers.

**Part B — Architectural prose.** One short paragraph per architectural concern
found in the codebase. At minimum cover module boundary rules (what packages may
and may not import from each other) and the security model (authentication
mechanism(s), authorization approach, where it is enforced). Also cover any of
these that are present: multi-tenancy, audit logging, distributed tracing /
correlation IDs, idempotent message processing, bulk processing patterns,
optimistic/pessimistic locking.

### Section 3 — Capabilities

A Markdown table, one row per distinct capability (not per class, not per
endpoint — group related endpoints into one feature row):

| Feature Name | Business Function | Technical Implementation |
|---|---|---|

- **Feature Name**: bold, concise (2–5 words), e.g. `**JWT Authentication**`.
- **Business Function**: one sentence from a user/operator perspective; no
  implementation details.
- **Technical Implementation**: pack in concrete detail — HTTP method + path per
  endpoint (`POST /v1/orders`); key class/function/handler names; tables read
  from / written to; cache keys and TTLs; message topics/queues with event
  names; status enum values and transitions (`CREATED → PROCESSING → DONE`);
  batch/pagination limits, versioning/locking strategy; config keys that
  enable/disable the feature; external services called by name.

Cover every capability: all auth flows, all domain CRUD and search, all
bulk/batch operations, all async flows, all external integrations, all platform
cross-cutting features (audit, rate limiting, tracing, email), and any stub or
planned modules (mark them as stubs).

### Section 4 — Input / Output: Data Sources and Sinks

One numbered subsection per external system that is actually wired up. Number
from 4.1 in discovery order; skip systems not present.

**Relational database** — Role (one sentence on what it stores); Connection
(each config key + default: host, port, db name, credentials, driver, pool
settings, migration tool + strategy); Schema tables grouped by domain, each
group a `| Table | Description | Key Columns |` table where Table is
schema-qualified if schemas exist and Key Columns lists PK type, important FKs
with target table, status/enum columns with allowed values, JSON blobs, and
version/audit columns.

**Cache (Redis / Memcached / Hazelcast / Ignite)** — Role; Connection (host,
port, password, default TTL, pool, enabled flag); a `| Key Pattern | Value Shape
| TTL | Description |` table, one row per logical namespace, where Value Shape
names the serialized type and its notable fields (e.g. `JSON {userId, roles[],
exp}`, `String count`, `Hash session→{...}`), noting how it is populated and
when evicted.

**Message broker (Kafka / RabbitMQ / SQS / NATS / Pub-Sub)** — Role; Connection
(bootstrap servers/host, consumer group, ack mode, retry policy, DLQ config,
enabled flag); a `| Topic/Queue | Direction | Publishers | Consumers | Event
Names |` table where Direction is `IN` / `OUT` / `INTERNAL`. Then, for the I/O
schema, a **per-event payload table** `| Event | Key/Partition | Payload Fields |`
where Payload Fields lists each field name with its type and whether it is
required (e.g. `orderId: UUID (req)`, `total: Money`, `status: OrderStatus
enum`), sourced from the message DTO / Avro / Protobuf / JSON-schema definition.
If a common envelope wraps every message, show its field names and types once and
note that payloads sit in its `data`/`payload` field.

**Email (SMTP / SES / SendGrid)** — Role; Connection (host, port, username, from
address/name, TLS, timeout); a `| Template | Trigger | Model Fields |` table
listing each template, what sends it, and the variables it binds (name + type),
plus the template location in the tree and the engine.

**External HTTP services** — Role; Framework (how clients are created); a
`| System | Endpoint (method + path) | Purpose | Config |` table. For each
endpoint also give the **request and response body schema** — the field names
and types of the request payload and the response object (e.g.
`req {sku: string, qty: int}` → `resp {reservationId: UUID, status: enum}`) —
sourced from the client DTOs, generated client, or OpenAPI/Swagger spec. Note
auth headers / API-key config keys where they apply.

**File system & object storage (local FS, NFS/shared volume, S3 / GCS / Azure
Blob)** — Role; Connection (bucket/container names, path roots, region,
endpoint, credentials config keys); a `| Path / Bucket Pattern | Direction |
Format | Record/Layout Schema |` table where Direction is `READ` / `WRITE` /
`BOTH`, Format is the on-disk format (`CSV`, `JSON`, `Parquet`, `XML`, image,
binary blob), and Record/Layout Schema lists the columns or record fields with
types (or the file-naming convention for blobs). Note retention/lifecycle and
whether the volume is shared across processes.

**File transfer (FTP / SFTP / batch file drops)** — Role; Connection (host,
port, username, key/credential config keys, remote directory); a `| Remote Path
| Direction | File Pattern | Format / Schema | Trigger |` table where Direction
is `PULL` (inbound) / `PUSH` (outbound), Trigger is the schedule or event that
moves the file, and Format / Schema gives the record layout with field types.

**Secrets / config store (Vault / AWS SSM / Secrets Manager / Consul / KMS)** —
Role; Connection (provider endpoint, auth method, namespace); a `| Secret / Key
Path | Purpose | Consumed By |` table. **Never print secret values** — list only
the key paths and what reads them.

**Streaming / realtime (WebSocket / SSE / gRPC streaming)** — Role; Connection
(endpoint, protocol, auth); a `| Channel / Stream | Direction | Protocol |
Message Schema |` table where Direction is `IN` / `OUT` / `BIDI` and Message
Schema lists the per-message field names + types.

**Scheduled / time triggers (cron / Quartz / scheduled jobs / timers)** — Role;
a `| Job | Schedule | Triggered Action | Idempotent? |` table where Schedule is
the cron expression or interval, Triggered Action names the handler invoked, and
Idempotent? notes whether re-firing is safe. These are I/O because time is the
input that drives the work.

**CLI I/O (stdin / stdout / args / environment)** — only for CLI tools or
scripts. Role; a `| Stream / Variable | Direction | Format / Schema |` table
covering significant stdin/stdout/stderr formats, command-line argument
structure, and environment variables read, each with its expected shape.

**Search / analytics engine (Elasticsearch / OpenSearch / Solr)** — Role;
Connection (host, cluster, auth config keys); a `| Index | Direction | Document
Schema |` table where Direction is `READ` / `WRITE` / `BOTH` and Document Schema
lists the mapped fields with their types and analyzers where notable.

### Section 5 — Exception Handling Inventory

One `### 5.N <module-name>` subsection per production module, then a table:

| File | Line | Type | Detail |
|---|---|---|---|

- **File**: filename only, no path.
- **Line**: line number of the `throw` / `catch` / `finally` keyword (or
  equivalent: `raise`, `except`, `rescue`, `recover`, `defer`, `panic`).
- **Type**: one of `throw`, `catch`, `finally`.
- **Detail**: for `throw`, the exception/error type and the triggering
  condition; for `catch`, the type(s) caught and the action taken (*log +
  swallow*, *log + rethrow*, *wrap + rethrow as `XxxException`*, *translate to
  domain exception*, *return fallback*, *add to failure list + continue*, *send
  to DLQ*); for `finally`, the cleanup/teardown/resource release performed.

Keywords by language: Java/Kotlin `throw `, `catch (`, `finally {`; C# `throw`,
`catch (`, `finally {`; Go `panic(`, `recover()`, `defer `; Python `raise`,
`except`, `finally:`; Clojure `throw`, `catch`, `finally`; Ruby `raise`,
`rescue`, `ensure`; Rust — note `panic!`, `?`, and `Result` error returns.

If a module has no exception handling in production source, write:
`No exception handling or throw statements found in production source.`

---

## Output format rules

1. Filename: `CODEBRIEF.md`, written to the project root.
2. Title: `# <System Name> — Project Brief`.
3. A table of contents with anchor links immediately after the title — only list
   subsections that have content.
4. `---` horizontal rule between every top-level section.
5. All Markdown tables use `|---|` column separators (alignment padding
   optional).
6. All code identifiers in backticks; status values and enum constants in
   `ALL_CAPS` where the source uses that form.
7. No emojis.
8. Section 4 subsections numbered from 4.1, Section 5 from 5.1, assigned in
   discovery order; skip numbers for systems not present.
9. Do not invent facts. If something cannot be determined from the source, write
   `Not determined from source` rather than guessing.

---

## Scope

**Apply to:** any application or service codebase where a structured
understanding of modules, capabilities, data flows, and error handling is
wanted — for onboarding, diagnostics, architecture review, or documentation.

**Skip:** test directories, generated code, vendored dependencies, and
build-output directories when gathering production facts (the exception
inventory and capability table are production-source only).
