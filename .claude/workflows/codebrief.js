export const meta = {
  name: 'codebrief',
  description: 'Analyse a codebase in parallel by module and write a CODEBRIEF.md project brief',
  whenToUse: 'Use for whole-codebase documentation. For a single file or quick summary, the /codebrief skill is faster.',
  phases: [
    { title: 'Survey', detail: 'Read build/config/bootstrap files; group source into modules; record the tech stack' },
    { title: 'Analyze', detail: 'One agent per module extracts capabilities, data I/O, and the exception inventory' },
    { title: 'Synthesize', detail: 'Compose the five-section CODEBRIEF.md from the surveyed stack and per-module facts' },
    { title: 'CoverageCheck', detail: 'Completeness critic: verify no module or external system was silently dropped' },
  ],
}

// args: optional path to scan (default '.')
const targetPath = (typeof args === 'string' && args.trim()) ? args.trim() : '.'

// ── Schemas ──────────────────────────────────────────────────────────────────

const SURVEY_SCHEMA = {
  type: 'object',
  properties: {
    systemName: { type: 'string' },
    domain: { type: 'string' },
    architecturalStyle: { type: 'string' },
    techStack: {
      type: 'object',
      properties: {
        language: { type: 'string' },
        framework: { type: 'string' },
        buildTool: { type: 'string' },
        databases: { type: 'array', items: { type: 'string' } },
        cache: { type: 'string' },
        messageBrokers: { type: 'array', items: { type: 'string' } },
        migrationTool: { type: 'string' },
        security: { type: 'string' },
        otherLibraries: { type: 'array', items: { type: 'string' } },
      },
      required: ['language', 'buildTool'],
    },
    buildConfigFiles: { type: 'array', items: { type: 'string' } },
    entryPoints: { type: 'array', items: { type: 'string' } },
    externalSystems: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['relational-db', 'document-store', 'cache', 'message-broker', 'email', 'http-service', 'file-storage', 'file-transfer', 'secrets-store', 'streaming', 'scheduler', 'cli-io', 'search-engine', 'other'] },
          name: { type: 'string' },
          connectionConfig: { type: 'array', items: { type: 'string' } },
        },
        required: ['kind', 'name'],
      },
    },
    modules: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          files: { type: 'array', items: { type: 'string' } },
          role: { type: 'string' },
        },
        required: ['name', 'files'],
      },
    },
    totalFiles: { type: 'number' },
  },
  required: ['systemName', 'techStack', 'modules', 'totalFiles', 'externalSystems'],
}

const MODULE_SCHEMA = {
  type: 'object',
  properties: {
    moduleName: { type: 'string' },
    filesRead: { type: 'array', items: { type: 'string' } },
    purpose: { type: 'string' },
    capabilities: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          featureName: { type: 'string' },
          businessFunction: { type: 'string' },
          technicalImplementation: { type: 'string' },
          isStub: { type: 'boolean' },
        },
        required: ['featureName', 'businessFunction', 'technicalImplementation'],
      },
    },
    dataIO: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          system: { type: 'string' },
          kind: { type: 'string', enum: ['relational-db', 'document-store', 'cache', 'message-broker', 'email', 'http-service', 'file-storage', 'file-transfer', 'secrets-store', 'streaming', 'scheduler', 'cli-io', 'search-engine', 'other'] },
          summary: { type: 'string' },
          // Structured I/O schema — populate the array(s) matching this system's kind.
          tables: {
            type: 'array',
            description: 'relational-db / document-store: one entry per table or collection',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                description: { type: 'string' },
                keyColumns: { type: 'string', description: 'PK type, FKs+targets, status/enum allowed values, JSON blobs, version/audit columns' },
              },
              required: ['name', 'keyColumns'],
            },
          },
          cacheKeys: {
            type: 'array',
            description: 'cache: one entry per logical key namespace',
            items: {
              type: 'object',
              properties: {
                pattern: { type: 'string' },
                valueShape: { type: 'string', description: 'serialized type + notable fields, e.g. JSON {userId, roles[], exp}' },
                ttl: { type: 'string' },
                lifecycle: { type: 'string', description: 'how populated / when evicted' },
              },
              required: ['pattern', 'valueShape'],
            },
          },
          events: {
            type: 'array',
            description: 'message-broker: one entry per event/message type',
            items: {
              type: 'object',
              properties: {
                topic: { type: 'string' },
                eventName: { type: 'string' },
                direction: { type: 'string', enum: ['IN', 'OUT', 'INTERNAL'] },
                payloadFields: { type: 'string', description: 'field name: type (req/opt) for each payload field, from the DTO/Avro/Protobuf/JSON-schema' },
                envelope: { type: 'string', description: 'shared wrapper field schema, if any' },
              },
              required: ['eventName', 'direction', 'payloadFields'],
            },
          },
          httpEndpoints: {
            type: 'array',
            description: 'http-service: one entry per outbound endpoint',
            items: {
              type: 'object',
              properties: {
                methodAndPath: { type: 'string' },
                purpose: { type: 'string' },
                requestSchema: { type: 'string', description: 'request body field names + types' },
                responseSchema: { type: 'string', description: 'response body field names + types' },
                configKeys: { type: 'string' },
              },
              required: ['methodAndPath', 'requestSchema', 'responseSchema'],
            },
          },
          emailTemplates: {
            type: 'array',
            description: 'email: one entry per template',
            items: {
              type: 'object',
              properties: {
                template: { type: 'string' },
                trigger: { type: 'string' },
                modelFields: { type: 'string', description: 'bound variable names + types' },
              },
              required: ['template', 'modelFields'],
            },
          },
          files: {
            type: 'array',
            description: 'file-storage / file-transfer: one entry per path or bucket pattern',
            items: {
              type: 'object',
              properties: {
                pathPattern: { type: 'string', description: 'path, bucket/container, or remote dir + file pattern' },
                store: { type: 'string', description: 'local-fs | nfs | s3 | gcs | azure-blob | ftp | sftp' },
                direction: { type: 'string', enum: ['READ', 'WRITE', 'BOTH', 'PULL', 'PUSH'] },
                format: { type: 'string', description: 'CSV | JSON | Parquet | XML | image | binary' },
                layoutSchema: { type: 'string', description: 'record fields + types, or blob naming convention' },
                trigger: { type: 'string', description: 'schedule/event that moves the file (transfer only)' },
              },
              required: ['pathPattern', 'store', 'direction', 'format', 'layoutSchema'],
            },
          },
          secrets: {
            type: 'array',
            description: 'secrets-store: one entry per secret/config key path — NEVER include secret values',
            items: {
              type: 'object',
              properties: {
                keyPath: { type: 'string' },
                provider: { type: 'string', description: 'vault | ssm | secrets-manager | consul | kms' },
                purpose: { type: 'string' },
                consumedBy: { type: 'string' },
              },
              required: ['keyPath', 'provider', 'purpose'],
            },
          },
          streams: {
            type: 'array',
            description: 'streaming: one entry per realtime channel (WebSocket/SSE/gRPC stream)',
            items: {
              type: 'object',
              properties: {
                channel: { type: 'string' },
                protocol: { type: 'string', description: 'websocket | sse | grpc-stream' },
                direction: { type: 'string', enum: ['IN', 'OUT', 'BIDI'] },
                messageSchema: { type: 'string', description: 'per-message field names + types' },
              },
              required: ['channel', 'protocol', 'direction', 'messageSchema'],
            },
          },
          schedules: {
            type: 'array',
            description: 'scheduler: one entry per scheduled/cron job',
            items: {
              type: 'object',
              properties: {
                job: { type: 'string' },
                schedule: { type: 'string', description: 'cron expression or interval' },
                action: { type: 'string', description: 'handler invoked' },
                idempotent: { type: 'string', description: 'is re-firing safe?' },
              },
              required: ['job', 'schedule', 'action'],
            },
          },
          cliIO: {
            type: 'array',
            description: 'cli-io: one entry per stdin/stdout/arg/env stream (CLI tools only)',
            items: {
              type: 'object',
              properties: {
                streamOrVar: { type: 'string', description: 'stdin | stdout | stderr | --flag | ENV_VAR' },
                direction: { type: 'string', enum: ['IN', 'OUT'] },
                formatSchema: { type: 'string', description: 'expected shape/format' },
              },
              required: ['streamOrVar', 'direction', 'formatSchema'],
            },
          },
          searchIndexes: {
            type: 'array',
            description: 'search-engine: one entry per index (Elasticsearch/OpenSearch/Solr)',
            items: {
              type: 'object',
              properties: {
                index: { type: 'string' },
                direction: { type: 'string', enum: ['READ', 'WRITE', 'BOTH'] },
                documentSchema: { type: 'string', description: 'mapped fields + types + analyzers where notable' },
              },
              required: ['index', 'direction', 'documentSchema'],
            },
          },
        },
        required: ['system', 'kind', 'summary'],
      },
    },
    exceptions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          file: { type: 'string' },
          line: { type: 'number' },
          type: { type: 'string', enum: ['throw', 'catch', 'finally'] },
          detail: { type: 'string' },
        },
        required: ['file', 'line', 'type', 'detail'],
      },
    },
    crossCuttingNotes: { type: 'array', items: { type: 'string' } },
  },
  required: ['moduleName', 'filesRead', 'purpose', 'capabilities', 'exceptions'],
}

// ── Shared reference passed to every analysis agent ───────────────────────────

const BRIEF_REF = `
CODE BRIEF — WHAT TO EXTRACT
============================
You are gathering the critical information that lets a new engineer understand a
project and its source modules. Write every code identifier (class, function,
config key, table, endpoint, enum value, topic, cache key) in backticks. Do not
invent facts — if something cannot be determined from the source, say so.

CAPABILITIES — one per distinct business capability, NOT one per class/endpoint.
  featureName: concise 2-5 words (e.g. "JWT Authentication", "Bulk Stock Adjust").
  businessFunction: one sentence from a user/operator view; no implementation detail.
  technicalImplementation: pack in concrete detail —
    - HTTP method + path per endpoint (e.g. POST /v1/orders)
    - key class / function / handler names
    - DB tables/collections read from / written to
    - cache keys + TTLs
    - message topics/queues + event names
    - status enum values + transitions (CREATED -> PROCESSING -> DONE / FAILED)
    - batch/pagination limits, optimistic/pessimistic locking
    - config keys that enable/disable the feature
    - external services called by name
  Mark planned/empty modules with isStub: true.

DATA I/O — for every external system this module touches, capture the channel's
SCHEMA, not just its name. Set kind and a one-line summary, then populate the
array matching the kind (follow the code through to the actual schema definition):
  relational-db / document-store -> tables[]: name, description, keyColumns
    (PK type, FKs+targets, status/enum allowed values, JSON blobs, version/audit cols)
  cache -> cacheKeys[]: pattern, valueShape (serialized type + notable fields,
    e.g. JSON {userId, roles[], exp}), ttl, lifecycle (populate/evict)
  message-broker -> events[]: topic, eventName, direction (IN/OUT/INTERNAL),
    payloadFields (field: type (req/opt) for EVERY field, read from the message
    DTO / Avro / Protobuf / JSON-schema), envelope (shared wrapper fields if any)
  http-service -> httpEndpoints[]: methodAndPath, purpose, requestSchema and
    responseSchema (body field names + types, from client DTOs or OpenAPI), configKeys
  email -> emailTemplates[]: template, trigger, modelFields (bound variable names + types)
  file-storage / file-transfer -> files[]: pathPattern, store (local-fs/nfs/s3/gcs/
    azure-blob/ftp/sftp), direction (READ/WRITE/BOTH/PULL/PUSH), format, layoutSchema
    (record fields + types or blob naming), trigger (for transfers)
  secrets-store -> secrets[]: keyPath, provider, purpose, consumedBy — NEVER the secret value
  streaming -> streams[]: channel, protocol (websocket/sse/grpc-stream), direction
    (IN/OUT/BIDI), messageSchema (per-message fields + types)
  scheduler -> schedules[]: job, schedule (cron/interval), action, idempotent
  cli-io -> cliIO[]: streamOrVar (stdin/stdout/--flag/ENV_VAR), direction, formatSchema
  search-engine -> searchIndexes[]: index, direction, documentSchema (mapped fields + types)
Do NOT stop at "publishes order.created" — record what fields order.created carries.
Do NOT stop at the database — files, object stores, secrets, streams, schedulers,
CLI I/O, and search indexes are all data sources/sinks; capture each one's schema.

EXCEPTIONS — every throw / catch / finally (and equivalents: raise, except,
rescue, recover, defer, panic) in PRODUCTION source of this module:
  file (name only), line (the keyword's line number), type (throw|catch|finally), detail:
    - throw: exception/error type + the triggering condition
    - catch: type(s) caught + action (log+swallow, log+rethrow, wrap+rethrow as XxxException,
             translate to domain exception, return fallback, add to failure list, send to DLQ)
    - finally: the cleanup/teardown/resource release performed
  Read the surrounding 5-10 lines before writing each detail. Exclude test files.

CROSS-CUTTING NOTES — anything relevant to the architecture overview: module
boundary rules, auth/authorization enforcement, multi-tenancy, audit logging,
tracing/correlation IDs, idempotent message processing, locking strategy.
`

// ── Phase 1: Survey ───────────────────────────────────────────────────────────

phase('Survey')

const survey = await agent(
  `You are surveying a codebase to set up a CODEBRIEF.md generation.

Target path: ${targetPath}

STEP 1 — STRUCTURAL FILES. Use Glob/Grep to find and read the build and config
files that describe the project's shape:
  build/deps : build.gradle, build.gradle.kts, pom.xml, go.mod, *.csproj, *.fsproj,
               deps.edn, project.clj, package.json, Cargo.toml, requirements.txt,
               pyproject.toml, Gemfile, mix.exs
  config     : application.yml, application.properties, appsettings.json, config.edn,
               .env.example, docker-compose.yml, Dockerfile, *.tf, k8s manifests
  bootstrap  : main.*, Application.*, Program.cs, index.*, app.*, Startup.cs, DI wiring
Read these to determine the system name, business domain, architectural style,
and the full technology stack (language+version, framework+version, build tool,
databases, cache, message brokers, migration tool, security approach, other key
libraries). From the config files, identify every EXTERNAL SYSTEM the app wires
up — relational/document DB, cache, message broker, email, outbound HTTP, file &
object storage (local/NFS/S3/GCS/Azure Blob), file transfer (FTP/SFTP), secrets/
config store (Vault/SSM/Consul), streaming/realtime (WebSocket/SSE/gRPC),
scheduler (cron/Quartz), CLI I/O (for CLI tools), and search engine
(Elasticsearch/OpenSearch/Solr) — and the connection config keys for each.

STEP 2 — ENUMERATE SOURCE FILES. Use Glob to find ALL production source files
(**/*.java, **/*.kt, **/*.scala, **/*.go, **/*.cs, **/*.ts, **/*.tsx, **/*.js,
**/*.py, **/*.rb, **/*.rs, **/*.clj — whichever are present). EXCLUDE test
directories (test, tests, spec, __tests__, *_test.*, *Test.*, *.spec.*),
generated code, and vendored dependencies.

STEP 3 — GROUP INTO MODULES. Group files by top-level package directory or
meaningful subdirectory representing a coherent functional area (a bounded
context, a service, a layer). Give each module a short role description. Every
production source file must belong to exactly one module.

Return the complete structured survey.`,
  { label: 'survey', phase: 'Survey', schema: SURVEY_SCHEMA }
)

log(`System: ${survey.systemName} — ${survey.techStack.language}, ${survey.techStack.framework || 'no framework'}`)
log(`Surveyed ${survey.totalFiles} files across ${survey.modules.length} modules`)
log(`External systems: ${survey.externalSystems.map(s => `${s.name} (${s.kind})`).join(', ') || 'none detected'}`)

// ── Phase 2: Analyze — one agent per module ───────────────────────────────────

phase('Analyze')

const ANALYSIS_PROMPT = (mod) => `You are analysing the "${mod.name}" module of ${survey.systemName} for a CODEBRIEF.md.

Module role (from survey): ${mod.role || 'unknown'}
Tech stack: ${survey.techStack.language}${survey.techStack.framework ? ', ' + survey.techStack.framework : ''}

${BRIEF_REF}

Files to analyse (READ EVERY ONE — do not skip based on filename):
${mod.files.map(f => `  - ${f}`).join('\n')}

For each file:
1. Read it fully.
2. Extract the module's business capabilities (grouped, not one-per-class).
3. Record every external-system interaction (data I/O) with concrete detail.
4. Record every throw/catch/finally (and equivalents) for the exception inventory.
5. Note any cross-cutting architectural concerns.

Be exhaustive on the exception inventory — it must cover every production file in
the module. Return the structured result.`

const moduleResults = (await pipeline(
  survey.modules,
  mod => agent(ANALYSIS_PROMPT(mod), {
    label: `analyze:${mod.name}`,
    phase: 'Analyze',
    schema: MODULE_SCHEMA,
  }),
)).filter(Boolean)

const totalCapabilities = moduleResults.reduce((n, r) => n + r.capabilities.length, 0)
const totalExceptions = moduleResults.reduce((n, r) => n + r.exceptions.length, 0)
const totalFilesRead = moduleResults.reduce((n, r) => n + r.filesRead.length, 0)
log(`Analyzed ${moduleResults.length} modules: ${totalCapabilities} capabilities, ${totalExceptions} exception sites, ${totalFilesRead} files read`)

// ── Phase 3: Synthesize — write CODEBRIEF.md ─────────────────────────────────

phase('Synthesize')

const report = await agent(
  `You are writing the final CODEBRIEF.md for ${survey.systemName}.

All facts have already been gathered. Compose them into the report — do not
re-scan the codebase except to confirm a specific detail you need to resolve a
contradiction. Use the Write tool to write the finished report to a file named
CODEBRIEF.md in the project root (${targetPath}/CODEBRIEF.md).

=== SURVEY (stack, modules, external systems) ===
${JSON.stringify(survey, null, 2)}

=== PER-MODULE ANALYSIS (capabilities, data I/O, exceptions, cross-cutting) ===
${JSON.stringify(moduleResults, null, 2)}

Write CODEBRIEF.md with EXACTLY these five sections, following the format rules below.

SECTION 1 — Project Summary (3-5 paragraphs):
  P1 What the system is — name, domain, one-sentence purpose, then the lifecycle/
     process it owns and the major operational domains (named explicitly).
  P2 Architectural style — monolith/modular-monolith/microservice/CLI/library;
     name the top-level modules and what each owns; how cross-module communication
     works and what is forbidden.
  P3 Technology stack — one line: language+version, framework+version, build tool,
     database(s), cache, broker(s), migration tool, security approach, key libs.
  P4 End-to-end flow — numbered list of 5-8 steps tracing a typical request from
     entry point through persistence and back, including async/cache/external calls.

SECTION 2 — Architecture Overview:
  Part A — an ASCII box diagram: app boundary + composition root, internal modules
    with 2-4 word labels, a shared/infrastructure layer, external systems, and
    arrows showing data-flow direction.
  Part B — one short paragraph per architectural concern actually present: module
    boundary rules, security model (authn mechanism, authz approach, where enforced),
    and any of multi-tenancy / audit logging / tracing / idempotent processing /
    bulk patterns / locking strategy that appear in the cross-cutting notes.

SECTION 3 — Capabilities: a single Markdown table
  | Feature Name | Business Function | Technical Implementation |
  One row per distinct capability (merge duplicates reported by different modules).
  Bold feature names. Mark stubs. Pack the technical column with concrete detail.

SECTION 4 — Input / Output: Data Sources and Sinks. One numbered subsection (4.1,
  4.2, ...) per external system in the survey + module data I/O, in discovery order.
  Per the system kind, include Role, Connection (config keys + defaults), and the
  full I/O SCHEMA from the structured dataIO fields:
    relational-db -> | Table | Description | Key Columns | (from tables[])
    cache -> | Key Pattern | Value Shape | TTL | Description | (from cacheKeys[])
    message-broker -> | Topic/Queue | Direction | Publishers | Consumers | Event Names |
      PLUS a per-event payload table | Event | Key/Partition | Payload Fields | (from events[])
    http-service -> | System | Endpoint | Purpose | Config | PLUS request/response
      body schemas per endpoint (from httpEndpoints[])
    email -> | Template | Trigger | Model Fields | (from emailTemplates[])
    file-storage / file-transfer -> | Path/Bucket Pattern | Direction | Format |
      Record/Layout Schema | (from files[]; include remote host + trigger for transfers)
    secrets-store -> | Secret/Key Path | Purpose | Consumed By | (from secrets[]; never print values)
    streaming -> | Channel | Direction | Protocol | Message Schema | (from streams[])
    scheduler -> | Job | Schedule | Triggered Action | Idempotent? | (from schedules[])
    cli-io -> | Stream/Variable | Direction | Format/Schema | (from cliIO[])
    search-engine -> | Index | Direction | Document Schema | (from searchIndexes[])
  Preserve the field-level payload/column/request-response detail — do not collapse
  it back to bare names. Merge the same system reported by multiple modules.

SECTION 5 — Exception Handling Inventory. One "### 5.N <module-name>" subsection per
  module, each with a table:
  | File | Line | Type | Detail |
  Populate from the exceptions arrays. If a module reported no exceptions, write:
  "No exception handling or throw statements found in production source."

FORMAT RULES:
1. Title: "# ${survey.systemName} — Project Brief"
2. Table of contents with anchor links right after the title; only list subsections that have content.
3. "---" horizontal rule between every top-level section.
4. All tables use |---| separators. All code identifiers in backticks. Enum/status values in ALL_CAPS where the source uses it.
5. No emojis. Do not invent facts — write "Not determined from source" where unknown.
6. Section 4 numbered from 4.1, Section 5 from 5.1, in discovery order; skip numbers for absent systems.

After writing the file, return a short plain-text summary: the path written, the
section count, the number of capabilities, external systems, and exception sites
documented.`,
  { label: 'synthesize', phase: 'Synthesize' }
)

// ── Phase 4: Completeness critic ──────────────────────────────────────────────

phase('CoverageCheck')

const analyzedModules = new Set(moduleResults.map(r => r.moduleName))
const missingModules = survey.modules.filter(m => !analyzedModules.has(m.name))

const documentedSystems = new Set(
  moduleResults.flatMap(r => (r.dataIO || []).map(d => d.system.toLowerCase()))
)
const undocumentedSystems = survey.externalSystems.filter(
  s => !documentedSystems.has(s.name.toLowerCase())
)

if (missingModules.length === 0 && undocumentedSystems.length === 0) {
  log('CoverageCheck: every surveyed module was analysed and every external system is referenced — no gaps')
  return report
}

log(`CoverageCheck: ${missingModules.length} module(s) unanalysed, ${undocumentedSystems.length} external system(s) not referenced by any module`)

const coverageReport = await agent(
  `You are a completeness critic for a CODEBRIEF.md generation of ${survey.systemName}.

The survey identified these modules and external systems. Some were not covered
by the per-module analysis or are not referenced in any module's data I/O.

UNANALYSED MODULES (${missingModules.length}):
${missingModules.map(m => `  - ${m.name} (${m.files.length} files): ${m.files.join(', ')}`).join('\n') || '  none'}

EXTERNAL SYSTEMS NOT REFERENCED BY ANY MODULE (${undocumentedSystems.length}):
${undocumentedSystems.map(s => `  - ${s.name} (${s.kind}); config: ${(s.connectionConfig || []).join(', ') || 'n/a'}`).join('\n') || '  none'}

For each gap:
1. For an unanalysed module: read its files and report its capabilities, data I/O,
   and notable exception sites in the CODEBRIEF format.
2. For an unreferenced external system: determine whether it is genuinely unused
   (configured but not wired) or whether a module uses it without the survey
   noticing — read the likely caller files to confirm.

If you find content that should be added to CODEBRIEF.md, read the existing
${targetPath}/CODEBRIEF.md and use the Edit/Write tool to fold it into the
correct section. Return a plain-text summary of what you added, closing with:
  COVERAGE VERDICT: COMPLETE — no gaps, or all gaps were genuinely empty
  COVERAGE VERDICT: GAPS FILLED — <N> addition(s) folded into CODEBRIEF.md`,
  { label: 'coverage-critic', phase: 'CoverageCheck' }
)

return report + '\n\n---\nCOVERAGE CHECK\n' + coverageReport
