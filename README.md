# codebrief

A Claude Code skill that analyses a codebase, extracts the critical information
needed to understand the project and its source modules, and writes a structured
`CODEBRIEF.md` document to the project root.

Use it for; onboarding, diagnostics, context for AI assistants,
architecture review, or as living project documentation.
It should work for Java, Kotlin, C#, Go, Clojure, Python, Ruby, Rust,
TypeScript — any language with discoverable source files.

---

## What it produces

`CODEBRIEF.md` has five sections:

| Section | Contents |
|---|---|
| 1. Project Summary | What the system is, architectural style, technology stack, end-to-end request flow |
| 2. Architecture Overview | ASCII module diagram + prose on boundary rules, security model, and cross-cutting concerns |
| 3. Capabilities | A table — one row per business capability, with concrete technical detail per row |
| 4. Data Sources and Sinks | One subsection per wired-up external system — databases, caches, brokers, email, HTTP services, file & object storage, file transfer, secrets stores, streaming, schedulers, CLI I/O, search engines — each with its field-level I/O schema |
| 5. Exception Handling Inventory | Per-module table of every `throw` / `catch` / `finally` and the action taken |

Every code identifier — classes, functions, config keys, tables, endpoints, enum
values, topics, cache keys — is written in backticks. Facts that cannot be
determined from the source are marked `Not determined from source` rather than
guessed.

---

## Sample output

An abridged `CODEBRIEF.md` for a fictional `orders-service`. The real output is
longer — this excerpt shows the shape of each section and the field-level I/O
schema detail the skill captures.

````markdown
# Orders Service — Project Brief

## Table of Contents
- [1. Project Summary](#1-project-summary)
- [2. Architecture Overview](#2-architecture-overview)
- [3. Capabilities](#3-capabilities)
- [4. Input / Output: Data Sources and Sinks](#4-input--output-data-sources-and-sinks)
- [5. Exception Handling Inventory](#5-exception-handling-inventory)

---

## 1. Project Summary

`orders-service` is the order-lifecycle bounded context of an e-commerce
platform. It owns the order from cart checkout through payment, fulfilment, and
delivery confirmation, covering three operational domains: `checkout`, `payment`,
and `fulfilment`.

It is a modular monolith built on `Spring Boot 3.2` (`Java 21`). The top-level
modules are `web` (REST API), `domain` (order aggregate + state machine),
`messaging` (Kafka consumers/producers), and `infra` (persistence, cache,
outbound HTTP). Cross-module calls go through `domain` interfaces; `web` may not
import `infra` directly...

**Technology stack:** `Java 21`, `Spring Boot 3.2`, Gradle, `PostgreSQL 16`,
`Redis 7`, `Apache Kafka`, `Flyway` migrations, `Spring Security` (JWT).

**End-to-end flow:**
1. `POST /v1/orders` hits `OrderController.create`...
2. `OrderService.place` writes the order and an outbox row in one transaction...
3. ...

---

## 3. Capabilities

| Feature Name | Business Function | Technical Implementation |
|---|---|---|
| **Order Placement** | Lets a customer submit a cart as an order | `POST /v1/orders` → `OrderController.create` → `OrderService.place`; writes `orders`, `order_lines`; emits `order.placed`; status `CREATED → PENDING_PAYMENT` |
| **Payment Capture** | Charges the customer for a pending order | `PaymentService.capture`; calls Stripe; writes `payments`; idempotency key `order:{id}:capture`; status `PENDING_PAYMENT → PAID / FAILED` |

---

## 4. Input / Output: Data Sources and Sinks

### 4.1 Relational Database (PostgreSQL)

**Role:** System of record for orders, lines, and payments.

**Connection:** `spring.datasource.url` (`jdbc:postgresql://localhost:5432/orders`),
`hikari.maximum-pool-size=10`; `Flyway` `validate` on startup.

| Table | Description | Key Columns |
|---|---|---|
| `orders` | One row per order | `id UUID PK`, `customer_id UUID FK→customers`, `status OrderStatus (CREATED, PENDING_PAYMENT, PAID, SHIPPED, CANCELLED)`, `version BIGINT (optimistic lock)` |
| `payments` | Capture/refund attempts | `id UUID PK`, `order_id UUID FK→orders`, `amount NUMERIC(12,2)`, `idempotency_key TEXT UNIQUE` |

### 4.2 Message Broker (Kafka)

**Role:** Publishes order lifecycle events; consumes shipment updates.

**Connection:** `spring.kafka.bootstrap-servers=localhost:9092`, consumer group
`orders-service`, acks `all`, 3 retries, DLQ `orders.DLT`.

| Topic | Direction | Publishers | Consumers | Event Names |
|---|---|---|---|---|
| `orders.events` | OUT | `OrderEventProducer` | external | `order.placed`, `order.paid` |
| `shipping.events` | IN | external | `ShipmentConsumer` | `shipment.dispatched` |

**Per-event payloads:**

| Event | Key/Partition | Payload Fields |
|---|---|---|
| `order.placed` | `orderId` | `orderId: UUID (req)`, `customerId: UUID (req)`, `total: Money`, `lines: LineItem[]`, `placedAt: Instant` |
| `shipment.dispatched` | `orderId` | `orderId: UUID (req)`, `trackingId: String`, `carrier: String`, `dispatchedAt: Instant` |

### 4.3 File & Object Storage (S3)

**Role:** Stores generated invoice PDFs.

**Connection:** `aws.s3.bucket=order-invoices`, `aws.region=eu-west-1`.

| Path / Bucket Pattern | Direction | Format | Record/Layout Schema |
|---|---|---|---|
| `s3://order-invoices/{year}/{orderId}.pdf` | WRITE | PDF (binary) | Naming: `{year}/{orderId}.pdf`; generated by `InvoiceRenderer` |

---

## 5. Exception Handling Inventory

### 5.1 domain

| File | Line | Type | Detail |
|---|---|---|---|
| `OrderService.java` | 88 | throw | `IllegalStateException` when capturing payment on a non-`PENDING_PAYMENT` order |
| `OrderService.java` | 142 | catch | `StripeException` — translate to domain `PaymentDeclinedException` + rethrow |

### 5.2 messaging

| File | Line | Type | Detail |
|---|---|---|---|
| `ShipmentConsumer.java` | 57 | catch | `DeserializationException` — log + send to DLQ `orders.DLT`, ack to skip |
````

---

## How it works

The skill drives a six-step scanning protocol before writing anything:

1. **Locate structural files** — build/dependency, config, and bootstrap files
   that describe the project's shape.
2. **Enumerate and group source files into modules** (test directories excluded).
3. **Read structural files first** — to fix the stack, connection config, and
   module wiring.
4. **Read data-model and API files** — for schema tables and the endpoint list.
5. **Read domain, messaging, and infrastructure files module by module** — for
   capabilities, data I/O, and the full exception inventory.
6. **Completeness checkpoint** — confirm every module was read before writing.

For large codebases, a multi-agent workflow parallelises step 5 — one agent per
module — and adds a completeness critic that checks no module or external system
was silently dropped.

---

## Pairs well with saga-smell

codebrief is a strong companion to the
[saga-smell](https://github.com/johncoleman-thoughtworks/saga-smell-skill) skill —
they answer two halves of the same question. codebrief tells you **what** a system
does and **where** its effects land; saga-smell tells you **whether** those effects
are safe under failure.

The connection is concrete. codebrief's Section 4 enumerates every data source and
sink with field-level detail — the DB writes, Kafka publishes, outbound HTTP calls,
cache writes, and notifications that saga-smell treats as *observable effects*. The
per-event payload tables and per-capability technical rows surface exactly the
multi-effect business operations (e.g. "write `orders`, emit `order.placed`, charge
Stripe") that are candidates for missing compensation, out-of-order publishes, or
non-idempotent retries.

A natural workflow:

1. **Run codebrief first** to produce `CODEBRIEF.md` and build a map of the modules,
   capabilities, and I/O channels.
2. **Hand that map to saga-smell** — point its scan at the modules and flows codebrief
   surfaced as multi-effect (Section 3 capabilities that touch 2+ systems, Section 4
   topics with `OUT` direction next to DB writes).
3. **Feed `CODEBRIEF.md` back as context** for any AI-assisted review: it gives the
   reviewing agent the architectural and data-flow grounding that makes saga-smell's
   ACH evaluation sharper and its findings easier to triage.

In short: codebrief is the *documentation and orientation* pass; saga-smell is the
*consistency and correctness* pass over the same effect surface.

---

## Installation

### Option A — project skill (recommended for teams)

Adds the skill to a single repository, committed to version control so all team
members and CI have it automatically.

```bash
# From your project root
git clone https://github.com/johncoleman-thoughtworks/codebrief-skill /tmp/codebrief

mkdir -p .claude/skills .claude/workflows
cp -r /tmp/codebrief/skills/codebrief .claude/skills/
cp /tmp/codebrief/.claude/workflows/codebrief.js .claude/workflows/
```

### Option B — user skill (available in all your projects)

```bash
git clone https://github.com/johncoleman-thoughtworks/codebrief-skill /tmp/codebrief

mkdir -p ~/.claude/skills ~/.claude/workflows
cp -r /tmp/codebrief/skills/codebrief ~/.claude/skills/
cp /tmp/codebrief/.claude/workflows/codebrief.js ~/.claude/workflows/
```

### Option C — install script (both options via flag)

```bash
curl -fsSL https://raw.githubusercontent.com/johncoleman-thoughtworks/codebrief-skill/main/install.sh | bash
# Or project-scoped:
curl -fsSL https://raw.githubusercontent.com/johncoleman-thoughtworks/codebrief-skill/main/install.sh | bash -s -- --project
```

### Option D — slash command only

```bash
mkdir -p .claude/commands
cp /path/to/codebrief/.claude/commands/codebrief.md .claude/commands/
```

---

## Usage

### Single-pass brief (skill / slash command)

```
# Brief the current project
/codebrief

# Scope to a path
/codebrief ./services/orders

# Triggered automatically when you ask:
"generate a code brief for this project"
"document this project as CODEBRIEF.md"
"summarise the architecture of this codebase"
```

The skill investigates the build, config, and source files, then writes
`CODEBRIEF.md` to the project root.

### Whole-codebase brief (multi-agent workflow)

For large codebases, the workflow fans out one agent per module, then synthesises
a single brief.

```
# Ask Claude directly:
"run the codebrief workflow on ./src"
"deep code brief of this codebase"
```

The workflow runs four phases:

1. **Survey** — reads build/config/bootstrap files, fixes the tech stack and
   external systems, and groups source files into modules.
2. **Analyze** — one agent per module extracts capabilities, data I/O, and the
   exception inventory, in parallel.
3. **Synthesize** — composes the five-section `CODEBRIEF.md` and writes it to
   the project root.
4. **CoverageCheck** — a completeness critic confirms no module or external
   system was dropped, folding in anything missed.

### In CI (Anthropic API)

`.github/workflows/codebrief.yml` regenerates `CODEBRIEF.md` on pushes to the
default branch and opens a pull request when the brief is out of date. It uses
the skill content as the system prompt and emits the brief to stdout (no
filesystem write access required in CI).

---

## Repository layout

```
codebrief/
├── skills/
│   └── codebrief/
│       └── SKILL.md                  # Skill entry point — scanning protocol + report spec
├── .claude/
│   ├── commands/
│   │   └── codebrief.md              # Slash command wrapper
│   └── workflows/
│       └── codebrief.js              # Multi-agent workflow (whole-codebase brief)
├── .github/
│   └── workflows/
│       └── codebrief.yml             # CI integration — regenerate + PR
├── install.sh                        # One-line installer
├── README.md
└── LICENSE
```

---

## License

MIT
