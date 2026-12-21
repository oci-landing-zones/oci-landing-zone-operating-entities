# Module 02 / OCI / 00 — FOCUS ingestion and remediation

## Purpose

This module belongs to `02_providers/OCI/00_ingestion`. It owns OCI-specific CSV ingestion and remediation in `FOCUSPLATFORM`. All years share `OCI_FOCUS_REPORTS`, one raw stage, and one serialized remediation worker. The common Module 01 job and Notifications topic remain owned by the core. No OCI ingestion object is shared with future AWS, Azure, or GCP providers.

## Supported source structures

This module handles OCI FOCUS 1.0 reports. Python configuration asks for the
source column count, explicitly accepting only `49` or `53` with no default.
It expects original Oracle CSV headers, source order and values. The selected
format creates one native structure, not two simultaneous landing tables.

| Source property | 49-column format | 53-column format |
| --- | --- | --- |
| Landing and raw stage columns | 49 | 53 |
| Native reference / second landing PK column | `OCI_REFERENCENUMBER` | `X_REFERENCENUMBER` |
| Billing-period pipeline mask | `YYYY-MM-DD` | UTC ISO timestamp with seconds |
| Charge-period pipeline mask | UTC ISO timestamp with minutes | UTC ISO timestamp with seconds |
| Raw tags | `TAGS JSON` in landing, `TAGS CLOB` in stage | Same |
| Source-only legacy field | `CHARGESUBCATEGORY` | Absent |
| Additional fields | Absent | `CHARGECLASS`, `COMMITMENTDISCOUNTSTATUS`, `CONTRACTEDCOST`, `CONTRACTEDUNITPRICE`, `REGIONNAME` |

The 16 renamed fields are `INVOICEISSUER`/`INVOICEISSUERNAME`,
`PROVIDER`/`PROVIDERNAME`, `PUBLISHER`/`PUBLISHERNAME`, `REGION`/`REGIONID`,
`USAGEQUANTITY`/`CONSUMEDQUANTITY`, `USAGEUNIT`/`CONSUMEDUNIT`, and the ten
`OCI_`/`X_` extension fields listed in the native schemas below. The other
32 names are shared. Source order differs; fields must not be aligned by position
across formats. `CHARGESUBCATEGORY` and `CHARGECLASS` are distinct concepts.

Storage, pipeline field lists, row insertion, recovery and tag reading select the
same format. Both layouts use the shared remediation ledgers and the same
duplicate policy described below. Internal audit and tag-value keys retain their existing canonical
names even when the native reference is `X_REFERENCENUMBER`.

Both native formats use the same installation sequence, including the selected
OAC module and pipeline startup. The [OAC module](03-oac-oci-focus-cost-detail.md#common-source-projection)
defines the common reporting projection over either native landing structure.

The installer selects native PL/SQL branches using `finops_focus_columns` in
`PLSQL_CCFLAGS`, which Oracle stores with each compiled unit. Explicit recompilation
must use `REUSE SETTINGS` or first apply the saved source-format selection.

## Daily and initial workflow

[Open the same workflow on its own page](diagrams/02-oci-ingestion-flow.mmd).

```mermaid
flowchart TD
    A["OCI FOCUS pipeline attempts a source file"] --> B{"Oracle file status?"}
    B -- COMPLETED --> C["Rows are already in OCI_FOCUS_REPORTS"]
    B -- FAILED --> D["Oracle status table retains the failed file"]
    E["Daily or initial FINOPS_CORE_DAILY run"] --> F["OCI_FOCUS_CORE_API.RUN acquires the shared OCI mutex"]
    D -.->|read by discovery| G
    F --> G["Scan every eligible pipeline; queue all new FAILED files"]
    G --> GC["Recheck all outstanding files: current Oracle state and attributable cause"]
    GC --> H{"Interrupted active file?"}
    H -- Yes --> I{"Recovery evidence safe?"}
    I -- Completed COPY --> J["Resume remaining stage rows"]
    I -- Dead empty COPY --> K["Requeue file as NEW"]
    I -- Ambiguous --> Z["Stop OCI run; report recovery error"]
    H -- No --> M{"Next admitted NEW file in this pipeline within its limit?"}
    K --> M
    M -- Yes --> NS{"Recheck Oracle state and cause"}
    NS -- COMPLETED --> NC["Close PIPELINE_LOADED; do not insert"]
    NS -- "RUNNING / PENDING / ambiguous" --> ND["Defer and report; recheck next coordinator run"]
    NS -- "Access / unknown cause" --> ND
    NC --> M
    ND --> M
    NS -- "FAILED with deterministic data cause" --> N["COPY_DATA loads one file into shared raw stage"]
    M -- No --> V["Finalize FINOPS_CORE_PIPELINE_RUN result"]
    N --> O{"COPY completed and row counts match?"}
    O -- No --> P["Record COPY ERROR; requeue only with proven inactive empty attempt"]
    P --> M
    O -- Yes --> J
    J --> RD{"Complete raw row already recorded for this file and original PK?"}
    RD -- Identical --> U
    RD -- Distinct or not recorded --> R["Convert and insert one remaining stage row"]
    R --> S{"Landing INSERT succeeds?"}
    S -- Yes --> T["Commit landing row, provenance ledger, counter, and stage deletion"]
    S -- "Exact landing PK only" --> SP["Retry original reference + ~ + full source-name hash; validate length"]
    SP -- "Insert succeeds" --> T
    SP -- "Data error / length / key conflict" --> U
    SP -- "Operational / unknown error" --> SD["Keep pending stage; report and defer"]
    S -- "Operational / unknown error" --> SD
    SD --> Z
    S -- "Other deterministic data error" --> U["Commit manual row, counter, and stage deletion"]
    T --> W{"Stage rows remain?"}
    U --> W
    W -- Yes --> RD
    W -- No --> X{"Stage empty and counts reconcile?"}
    X -- No --> Z
    X -- Yes --> Y["Mark file FULL or PARTIAL"]
    Y --> M
    V --> AB{"Another eligible pipeline?"}
    AB -- Yes --> M
    AB -- No --> AA["Core aggregates results and optionally sends report"]
    Z --> AA
```

Oracle pipelines load successful files directly into `OCI_FOCUS_REPORTS`. Under the shared OCI mutex, the coordinator scans every eligible pipeline before remediation, using generation-aware watermarks with overlap. New pipelines without a status table are skipped until a later run; Oracle's file statuses remain unchanged.

Every `FAILED` file is queued, including access failures and unknown causes. Before staging, the worker checks the current Oracle file status immediately and admits only a recognized deterministic data cause. Before each pending row, including recovery, an unambiguous current-generation `RUNNING` or `PENDING` status is polled every five seconds for up to 60 seconds per row. Recovery admission and its first row share that budget; later rows receive a fresh budget. Timeout retains the pending stage, defers the coordinator run and prevents another file from using the shared stage. `COMPLETED` closes tracking as `PIPELINE_LOADED` where safe, distinct from our `FULL`; missing or ambiguous evidence, generation changes and non-data failures retain their diagnostic handling and never authorize insertion. Outstanding classifications are reevaluated by the existing coordinator even when their original discovery window has passed.

One `COPY_DATA` call stages an admitted failed file. Decimal/UTC conversion and JSON parsing precede each landing insert. `OCI_FOCUS_REMED_ROW_API` owns the same insertion logic for normal processing and interruption recovery. A landing-PK conflict first receives automatic file-qualified reference handling; other deterministic row failures retain original evidence for manual review. Operational or unknown row failures retain the pending stage for diagnosis. The landing insert, durable row provenance, stage deletion and inserted counter share one commit; a failed accounting step rolls back the landing insert. Manual evidence, stage deletion and manual counter likewise commit together. `FULL` requires an empty stage, reconciled counts and every row inserted or manually resolved into landing; waived rows do not produce `FULL`.

A malformed CSV can fail before the row loop. COPY errors are recorded without bypassing the parser. A later coordinator run may requeue a failed copy only after establishing an empty stage, zero row outcomes, absent caller/operation sessions and no nonterminal matching load operation. Recovery decisions remain audited. An ambiguous attempt stays visible as `DEFERRED`.

Recovery compares file/stage accounting, load-operation and session evidence: a completed COPY resumes, a dead empty attempt requeues, and ambiguity blocks automatic action. Manual resolution validates the landing key before closing the item. The common daily job handles up to 2,000 files per pipeline, without imposing a per-file deadline, and optionally sends the combined report. Overlapping coordinator calls skip under the Core lock.

## Optional rolling-retention execution

Retention removes complete months from the landing independently of ingestion and remediation. The policy defaults to 24 months and accepts whole values of at least 12. Selection uses stored UTC charge periods, not file dates; the cutoff is the earlier of the current UTC year's start and the current month's start minus the policy. The current UTC year is protected, and later loads can reintroduce old charges.

Runs use a non-waiting lock and autonomous transactions. Each month's deletion and progress commit together: a failed month rolls back, earlier commits remain, and the next invocation marks abandoned `RUNNING` audits `FAILED`. Configuration is captured at run start; audits store metadata, not row copies.

Affected historical pipelines must be stopped and idle; checks repeat between monthly commits. The current-year pipeline may remain active. No automatic pipeline stop or database-wide writer lock is provided, so competing manual/recovery writes are excluded. A nonempty delete requires MV FAST-after-delete capability; preview does not test it. Retention does not refresh the MV, remove bucket objects/partitions, or guarantee segment-space reclamation.

A separate [manual range-cleanup script](../deployment/database-installation/maintenance-and-diagnostics.md#purge-expired-oci-focus-landing-rows) accepts explicit months and does not inherit the rolling policy's minimum-retention protection. Its invocation, writer coordination and recovery details are in [maintenance procedures](../deployment/database-installation/maintenance-and-diagnostics.md#configure-and-run-rolling-retention).

The [retention API](#oci_focus_retention_api) and [monthly job](#oci_focus_retention_monthly) are defined with the other routines below.

## Entity relationships

![OCI ingestion entity relationship diagram with complete table names](diagrams/02-oci-ingestion.svg)

The [full-size SVG](diagrams/02-oci-ingestion.svg) is the **physical ERD** for the OCI ingestion tables. It shows the remediation-file and row-provenance foreign keys. Rolling retention additionally declares `OCI_FOCUS_RETENTION_MONTH.RUN_ID` referencing `OCI_FOCUS_RETENTION_RUN.RUN_ID`, documented in the table definitions below; their logical associations are listed below and their processing sequence is shown in the workflow diagram.

| Parent | Child or target | Relationship |
| --- | --- | --- |
| `FINOPS_CORE_PROVIDER` | `FINOPS_CORE_PROVIDER_RUN` | Declared FK on `PROVIDER_CODE`. |
| `FINOPS_CORE_PROVIDER_RUN` | `FINOPS_CORE_PIPELINE_RUN` | Declared composite FK on `(RUN_ID, PROVIDER_CODE)`. |
| `OCI_FOCUS_FAIL_SCAN_CURSOR` | `OCI_FOCUS_FAIL_FILE`, `OCI_FOCUS_FAIL_SCAN_RUN` | Logical link by pipeline and generation; no declared FK. |
| `OCI_FOCUS_FAIL_FILE` | `OCI_FOCUS_REMED_FILE` | Declared composite FK on `(PIPELINE_NAME, GENERATION_NO, SOURCE_NAME_HASH)`. |
| `OCI_FOCUS_REMED_FILE` | `OCI_FOCUS_REMED_MANUAL`, `OCI_FOCUS_COPY_RECOVERY` | Logical file identity; no declared FK. |
| `OCI_FOCUS_REMED_FILE` | `OCI_FOCUS_REMED_ROW` | Declared composite FK on the three-part file identity. |
| `OCI_FOCUS_REMED_ROW` | `OCI_FOCUS_REPORTS` | Logical link on original charge period and final reference; no FK, so rolling retention remains independent. |
| `OCI_FOCUS_REMED_TARGET_CONFIG` | `OCI_FOCUS_REPORTS` | Configured target table name; no declared FK. |

File identity is `(PIPELINE_NAME, GENERATION_NO, SOURCE_NAME_HASH)`. The source name itself is also stored and checked to guard against a hash collision. A pipeline reset changes its status table/operation identity; the detector advances `GENERATION_NO`. An immutable source already `FULL` is never automatically replayed, including across generations; a repeated failure is deferred with the prior completion reason. Resets and source replacement are outside normal operation. Oracle-generated status tables are read only and are never purged by remediation.

## Landing and source pipelines

### Created object inventory

| Object | Type | Description |
| --- | --- | --- |
| [OCI_FOCUS_REPORTS](#oci_focus_reports) | Partitioned table | Typed OCI FOCUS landing shared by all source years. |
| [OCI_FOCUS_REMED_STAGE](#oci_focus_remed_stage) | Table | Shared raw CSV stage for one rejected file at a time. |
| [OCI_FOCUS_FAIL_SCAN_CURSOR](#oci_focus_fail_scan_cursor) | Table | Pipeline-generation identity and incremental scan watermark. |
| [OCI_FOCUS_FAIL_FILE](#oci_focus_fail_file) | Table | Discovered failed-file queue and Oracle source evidence. |
| [OCI_FOCUS_FAIL_SCAN_RUN](#oci_focus_fail_scan_run) | Table | Discovery-scan audit. |
| [OCI_FOCUS_REMED_FILE](#oci_focus_remed_file) | Table | Per-file remediation state and row counters. |
| [OCI_FOCUS_REMED_MANUAL](#oci_focus_remed_manual) | Table | Rejected rows awaiting or recording manual resolution. |
| [OCI_FOCUS_REMED_ROW](#oci_focus_remed_row) | Table | Durable per-file original/final key provenance and original row evidence. |
| [OCI_FOCUS_REMED_RUN](#oci_focus_remed_run) | Table | Per-pipeline remediation-run audit. |
| [OCI_FOCUS_COPY_RECOVERY](#oci_focus_copy_recovery) | Table | Durable interrupted-`COPY_DATA` decisions. |
| [OCI_FOCUS_REMED_TARGET_CONFIG](#oci_focus_remed_target_config) | Table | Approved landing target and enablement. |
| [OCI_FOCUS_REPORTS_PK](#oci_focus_reports) | Local PK index | Enforces the landing key within monthly partitions. |
| [OCI_FOCUS_FAIL_FILE_STATE_I](#oci_focus_fail_file), [OCI_FOCUS_REMED_ONE_ACTIVE](#oci_focus_remed_file) | Indexes | Select queue states and enforce one active file across OCI pipelines. |
| [OCI_FOCUS_REMED_MANUAL_PENDING_I](#oci_focus_remed_manual), [OCI_FOCUS_COPY_RECOVERY_FILE_I](#oci_focus_copy_recovery) | Indexes | Locate unresolved rows and recovery history. |
| [OCI_FOCUS_SOURCE_PREFIX](#oci_focus_source_prefix), [OCI_FOCUS_FILL_SOURCE_URIS](#oci_focus_fill_source_uris), [OCI_FOCUS_DISCOVER_FAILURES](#oci_focus_discover_failures) | Function and procedures | Resolve source URIs and discover new Oracle `FAILED` file statuses. |
| [OCI_FOCUS_REMED_ROW_API](#oci_focus_remed_row_api) | Package and body | Shared admission, rechecking, provenance and landing-PK remediation. |
| [OCI_FOCUS_REMED_MUTEX](#oci_focus_remed_mutex) | Package and body | Serializes use of the shared stage and remediation worker. |
| [OCI_FOCUS_REMED_NUMBER](#oci_focus_remed_number), [OCI_FOCUS_REMED_TIMESTAMP](#oci_focus_remed_timestamp), [OCI_FOCUS_REMEDIATE_FILES](#oci_focus_remediate_files) | Functions and procedure | Convert raw values and route each staged row to landing or manual review. |
| [OCI_FOCUS_COPY_RECOVERY_DECIDE](#oci_focus_copy_recovery_decide), [OCI_FOCUS_RECOVER_COPYING](#oci_focus_recover_copying), [OCI_FOCUS_RECOVER_ACTIVE_FILE](#oci_focus_recover_active_file) | Function and procedures | Decide and apply safe recovery of interrupted file work. |
| [OCI_FOCUS_RESOLVE_MANUAL_ROW](#oci_focus_resolve_manual_row), [OCI_FOCUS_GET_INGESTION_REPORT](#oci_focus_get_ingestion_report) | Procedures | Close a reviewed manual row and produce an on-demand ingestion report. |
| [OCI_FOCUS_CORE_API](#oci_focus_core_api) | Package and body | Provider adapter exposing `RUN` and `REPORT` to the shared core. |
| [OCI_FOCUS_REPORTS_LOAD_YYYY](#year-pipelines) | Oracle LOAD pipelines | One started pipeline per chosen source year; each targets the shared landing. Oracle creates its own `PIPELINE$...` job and status table. |
| [OCI_FOCUS_CREATE_CURRENT_YEAR](#oci_focus_create_current_year) | Procedure | Creates and starts the pipeline for the current year in the configured time zone when it is missing. |
| [OCI_FOCUS_PIPELINE_YEARLY](#oci_focus_pipeline_yearly) | Scheduler job | Invokes the rollover procedure on January 1 at 06:00 local time. |
| [OCI_FOCUS_RETENTION_CONFIG](#oci_focus_retention_config) | Table | Whole-month retention policy. |
| [OCI_FOCUS_RETENTION_RUN](#oci_focus_retention_run) | Table | Retention invocation audit and outcomes. |
| [OCI_FOCUS_RETENTION_MONTH](#oci_focus_retention_month) | Table | Per-month eligibility, deletion and commit progress. |
| [OCI_FOCUS_RETENTION_API](#oci_focus_retention_api) | Package and body | Preview and serialized monthly retention. |
| [OCI_FOCUS_RETENTION_MONTHLY](#oci_focus_retention_monthly) | Scheduler job | Disabled-by-default monthly retention invocation. |

Primary and unique constraints create additional supporting indexes on the owner tables. Oracle's pipeline status tables are read-only source evidence, not objects created by this module's SQL DDL.

### Year pipelines

The source location identifies a region, Object Storage namespace, bucket and optional base prefix within the tenancy's realm, with [source-specific IAM prerequisites](../deployment/database-installation/oci-resource-principal-iam.md#2-choose-the-source-policy). Oracle-managed defaults are the tenancy home region, namespace `bling`, the tenancy OCID as bucket name and prefix `FOCUS Reports/`; these values can be overridden. Immediate year prefixes define the source years available at installation. The [source configuration guide](../deployment/database-installation/python-installation.md#focus-report-source) owns the editable fields and bucket layout requirements. The installer creates one `OCI_FOCUS_REPORTS_LOAD_YYYY` LOAD pipeline per selected year through the current UTC year. Oracle-managed locations use `<prefix>/YYYY/*/*/*.csv.gz`; customer locations use `<base-prefix>/YYYY/*.csv.gz`. Both use wildcard matching with `regexuri` set to false. The installer configures the shared landing, the selected native 49- or 53-field order, gzip CSV settings, format-specific timestamp masks and a 60-minute interval. These pipelines are initially `STOPPED`. The startup step activates them after the OAC MV completes its initial empty `COMPLETE` refresh. A pipeline's `FAILED` file status triggers remediation.

### `OCI_FOCUS_CREATE_CURRENT_YEAR`

This invoker-rights procedure runs as `FOCUSPLATFORM` and resolves the pipeline API at runtime using the schema's configured execution privileges. It determines the new year in `FINOPS_CORE_SCHEDULE_CONFIG.TIME_ZONE`, the same zone used by its Scheduler job. A session lock serializes rollover attempts. If the current year's pipeline is missing, the procedure checks that the OCI provider is enabled and that the OAC initial-load gate is `COMPLETE`. It copies the previous year's load settings, changes the terminal year segment of the source location, and creates and starts the new pipeline against `FOCUSPLATFORM.OCI_FOCUS_REPORTS`. The pipeline can start before the first matching file arrives. An existing current-year pipeline keeps its current state.

### `OCI_FOCUS_PIPELINE_YEARLY`

The `FOCUSPLATFORM` Scheduler job invokes `OCI_FOCUS_CREATE_CURRENT_YEAR` once a year, on January 1 at 06:00 in the configured time zone. The [initial pipeline startup step](../deployment/database-installation/sql/install/02_providers/OCI/00_ingestion/01_start_oci_focus_pipelines.sql) registers it after the startup checks. See [annual pipeline maintenance](../deployment/database-installation/maintenance-and-diagnostics.md#annual-oci-focus-pipeline) to register it on an existing installation, apply a changed time zone or inspect its run history.

## Table columns and Oracle types

### `OCI_FOCUS_REPORTS`

**Named constraint:** `OCI_FOCUS_REPORTS_PK` (PRIMARY KEY).

The 49-column variant of `OCI_FOCUS_REPORTS` has exactly 49 CSV-order columns. Its monthly interval partition key is `CHARGEPERIODSTART TIMESTAMP(6)` and its local primary key is `(CHARGEPERIODSTART, OCI_REFERENCENUMBER)`. The fixed `P_INIT` partition holds values before 1 January 2024 and is normally empty because OCI FOCUS reports began in 2024. Oracle creates monthly interval partitions for inserted rows from 2024 onward. The chosen first pipeline year does not affect this table definition. The four FOCUS period timestamps are stored as UTC `TIMESTAMP(6)` values, avoiding session time-zone presentation shifts. `TAGS` uses Oracle's native `JSON` type. The landing uses `COMPRESS FOR QUERY HIGH`.

| Column | Type |
| --- | --- |
| `AVAILABILITYZONE` | `VARCHAR2(100)` |
| `BILLEDCOST` | `NUMBER` |
| `BILLINGACCOUNTID` | `VARCHAR2(256)` |
| `BILLINGACCOUNTNAME` | `VARCHAR2(512)` |
| `BILLINGCURRENCY` | `VARCHAR2(10)` |
| `BILLINGPERIODEND` | `TIMESTAMP(6)` |
| `BILLINGPERIODSTART` | `TIMESTAMP(6)` |
| `CHARGECATEGORY` | `VARCHAR2(100)` |
| `CHARGEDESCRIPTION` | `VARCHAR2(4000)` |
| `CHARGEFREQUENCY` | `VARCHAR2(100)` |
| `CHARGEPERIODEND` | `TIMESTAMP(6)` |
| `CHARGEPERIODSTART` | `TIMESTAMP(6)` |
| `CHARGESUBCATEGORY` | `VARCHAR2(100)` |
| `COMMITMENTDISCOUNTCATEGORY` | `VARCHAR2(100)` |
| `COMMITMENTDISCOUNTID` | `VARCHAR2(256)` |
| `COMMITMENTDISCOUNTNAME` | `VARCHAR2(512)` |
| `COMMITMENTDISCOUNTTYPE` | `VARCHAR2(100)` |
| `EFFECTIVECOST` | `NUMBER` |
| `INVOICEISSUER` | `VARCHAR2(256)` |
| `LISTCOST` | `NUMBER` |
| `LISTUNITPRICE` | `NUMBER` |
| `PRICINGCATEGORY` | `VARCHAR2(100)` |
| `PRICINGQUANTITY` | `NUMBER` |
| `PRICINGUNIT` | `VARCHAR2(100)` |
| `PROVIDER` | `VARCHAR2(100)` |
| `PUBLISHER` | `VARCHAR2(256)` |
| `REGION` | `VARCHAR2(100)` |
| `RESOURCEID` | `VARCHAR2(1500)` |
| `RESOURCENAME` | `VARCHAR2(1500)` |
| `RESOURCETYPE` | `VARCHAR2(512)` |
| `SERVICECATEGORY` | `VARCHAR2(512)` |
| `SERVICENAME` | `VARCHAR2(512)` |
| `SKUID` | `VARCHAR2(512)` |
| `SKUPRICEID` | `VARCHAR2(512)` |
| `SUBACCOUNTID` | `VARCHAR2(512)` |
| `SUBACCOUNTNAME` | `VARCHAR2(512)` |
| `TAGS` | `JSON` |
| `USAGEQUANTITY` | `NUMBER` |
| `USAGEUNIT` | `VARCHAR2(100)` |
| `OCI_REFERENCENUMBER` | `VARCHAR2(512)` |
| `OCI_COMPARTMENTID` | `VARCHAR2(1500)` |
| `OCI_COMPARTMENTNAME` | `VARCHAR2(512)` |
| `OCI_OVERAGEFLAG` | `VARCHAR2(10)` |
| `OCI_UNITPRICEOVERAGE` | `NUMBER` |
| `OCI_BILLEDQUANTITYOVERAGE` | `NUMBER` |
| `OCI_COSTOVERAGE` | `NUMBER` |
| `OCI_ATTRIBUTEDUSAGE` | `NUMBER` |
| `OCI_ATTRIBUTEDCOST` | `NUMBER` |
| `OCI_BACKREFERENCENUMBER` | `VARCHAR2(512)` |


#### 53-column landing variant

The same table name, partitioning and compression apply. Its local PK is `(CHARGEPERIODSTART, X_REFERENCENUMBER)`. Native source order and types are:

| Position | Column | Type |
| --- | --- | --- |
| 1 | `AVAILABILITYZONE` | `VARCHAR2(100)` |
| 2 | `BILLEDCOST` | `NUMBER` |
| 3 | `BILLINGACCOUNTID` | `VARCHAR2(256)` |
| 4 | `BILLINGACCOUNTNAME` | `VARCHAR2(512)` |
| 5 | `BILLINGCURRENCY` | `VARCHAR2(10)` |
| 6 | `BILLINGPERIODEND` | `TIMESTAMP(6)` |
| 7 | `BILLINGPERIODSTART` | `TIMESTAMP(6)` |
| 8 | `CHARGECATEGORY` | `VARCHAR2(100)` |
| 9 | `CHARGECLASS` | `VARCHAR2(100)` |
| 10 | `CHARGEDESCRIPTION` | `VARCHAR2(4000)` |
| 11 | `CHARGEFREQUENCY` | `VARCHAR2(100)` |
| 12 | `CHARGEPERIODEND` | `TIMESTAMP(6)` |
| 13 | `CHARGEPERIODSTART` | `TIMESTAMP(6)` |
| 14 | `COMMITMENTDISCOUNTCATEGORY` | `VARCHAR2(100)` |
| 15 | `COMMITMENTDISCOUNTID` | `VARCHAR2(256)` |
| 16 | `COMMITMENTDISCOUNTNAME` | `VARCHAR2(512)` |
| 17 | `COMMITMENTDISCOUNTSTATUS` | `VARCHAR2(100)` |
| 18 | `COMMITMENTDISCOUNTTYPE` | `VARCHAR2(100)` |
| 19 | `CONSUMEDQUANTITY` | `NUMBER` |
| 20 | `CONSUMEDUNIT` | `VARCHAR2(100)` |
| 21 | `CONTRACTEDCOST` | `NUMBER` |
| 22 | `CONTRACTEDUNITPRICE` | `NUMBER` |
| 23 | `EFFECTIVECOST` | `NUMBER` |
| 24 | `INVOICEISSUERNAME` | `VARCHAR2(256)` |
| 25 | `LISTCOST` | `NUMBER` |
| 26 | `LISTUNITPRICE` | `NUMBER` |
| 27 | `PRICINGCATEGORY` | `VARCHAR2(100)` |
| 28 | `PRICINGQUANTITY` | `NUMBER` |
| 29 | `PRICINGUNIT` | `VARCHAR2(100)` |
| 30 | `PROVIDERNAME` | `VARCHAR2(100)` |
| 31 | `PUBLISHERNAME` | `VARCHAR2(256)` |
| 32 | `REGIONID` | `VARCHAR2(100)` |
| 33 | `REGIONNAME` | `VARCHAR2(256)` |
| 34 | `RESOURCEID` | `VARCHAR2(1500)` |
| 35 | `RESOURCENAME` | `VARCHAR2(1500)` |
| 36 | `RESOURCETYPE` | `VARCHAR2(512)` |
| 37 | `SERVICECATEGORY` | `VARCHAR2(512)` |
| 38 | `SERVICENAME` | `VARCHAR2(512)` |
| 39 | `SKUID` | `VARCHAR2(512)` |
| 40 | `SKUPRICEID` | `VARCHAR2(512)` |
| 41 | `SUBACCOUNTID` | `VARCHAR2(512)` |
| 42 | `SUBACCOUNTNAME` | `VARCHAR2(512)` |
| 43 | `TAGS` | `JSON` |
| 44 | `X_REFERENCENUMBER` | `VARCHAR2(512)` |
| 45 | `X_COMPARTMENTID` | `VARCHAR2(1500)` |
| 46 | `X_COMPARTMENTNAME` | `VARCHAR2(512)` |
| 47 | `X_OVERAGEFLAG` | `VARCHAR2(10)` |
| 48 | `X_UNITPRICEOVERAGE` | `NUMBER` |
| 49 | `X_BILLEDQUANTITYOVERAGE` | `NUMBER` |
| 50 | `X_COSTOVERAGE` | `NUMBER` |
| 51 | `X_ATTRIBUTEDUSAGE` | `NUMBER` |
| 52 | `X_ATTRIBUTEDCOST` | `NUMBER` |
| 53 | `X_BACKREFERENCENUMBER` | `VARCHAR2(512)` |

### `OCI_FOCUS_REMED_STAGE`

For 49 columns, the same native names and order as landing; 48 raw `VARCHAR2(32767)` columns and `TAGS CLOB`. No extra visible columns. `NOCOMPRESS` preserves stable row identifiers for row-by-row processing and recovery. It holds at most one failed file at a time. For 53 columns, it uses exactly the 53-column landing names and order shown above, with 52 raw `VARCHAR2(32767)` columns and `TAGS CLOB`; `NOCOMPRESS` and single-file processing are unchanged.

| Column | Type |
| --- | --- |
| `AVAILABILITYZONE` | `VARCHAR2(32767)` |
| `BILLEDCOST` | `VARCHAR2(32767)` |
| `BILLINGACCOUNTID` | `VARCHAR2(32767)` |
| `BILLINGACCOUNTNAME` | `VARCHAR2(32767)` |
| `BILLINGCURRENCY` | `VARCHAR2(32767)` |
| `BILLINGPERIODEND` | `VARCHAR2(32767)` |
| `BILLINGPERIODSTART` | `VARCHAR2(32767)` |
| `CHARGECATEGORY` | `VARCHAR2(32767)` |
| `CHARGEDESCRIPTION` | `VARCHAR2(32767)` |
| `CHARGEFREQUENCY` | `VARCHAR2(32767)` |
| `CHARGEPERIODEND` | `VARCHAR2(32767)` |
| `CHARGEPERIODSTART` | `VARCHAR2(32767)` |
| `CHARGESUBCATEGORY` | `VARCHAR2(32767)` |
| `COMMITMENTDISCOUNTCATEGORY` | `VARCHAR2(32767)` |
| `COMMITMENTDISCOUNTID` | `VARCHAR2(32767)` |
| `COMMITMENTDISCOUNTNAME` | `VARCHAR2(32767)` |
| `COMMITMENTDISCOUNTTYPE` | `VARCHAR2(32767)` |
| `EFFECTIVECOST` | `VARCHAR2(32767)` |
| `INVOICEISSUER` | `VARCHAR2(32767)` |
| `LISTCOST` | `VARCHAR2(32767)` |
| `LISTUNITPRICE` | `VARCHAR2(32767)` |
| `PRICINGCATEGORY` | `VARCHAR2(32767)` |
| `PRICINGQUANTITY` | `VARCHAR2(32767)` |
| `PRICINGUNIT` | `VARCHAR2(32767)` |
| `PROVIDER` | `VARCHAR2(32767)` |
| `PUBLISHER` | `VARCHAR2(32767)` |
| `REGION` | `VARCHAR2(32767)` |
| `RESOURCEID` | `VARCHAR2(32767)` |
| `RESOURCENAME` | `VARCHAR2(32767)` |
| `RESOURCETYPE` | `VARCHAR2(32767)` |
| `SERVICECATEGORY` | `VARCHAR2(32767)` |
| `SERVICENAME` | `VARCHAR2(32767)` |
| `SKUID` | `VARCHAR2(32767)` |
| `SKUPRICEID` | `VARCHAR2(32767)` |
| `SUBACCOUNTID` | `VARCHAR2(32767)` |
| `SUBACCOUNTNAME` | `VARCHAR2(32767)` |
| `TAGS` | `CLOB` |
| `USAGEQUANTITY` | `VARCHAR2(32767)` |
| `USAGEUNIT` | `VARCHAR2(32767)` |
| `OCI_REFERENCENUMBER` | `VARCHAR2(32767)` |
| `OCI_COMPARTMENTID` | `VARCHAR2(32767)` |
| `OCI_COMPARTMENTNAME` | `VARCHAR2(32767)` |
| `OCI_OVERAGEFLAG` | `VARCHAR2(32767)` |
| `OCI_UNITPRICEOVERAGE` | `VARCHAR2(32767)` |
| `OCI_BILLEDQUANTITYOVERAGE` | `VARCHAR2(32767)` |
| `OCI_COSTOVERAGE` | `VARCHAR2(32767)` |
| `OCI_ATTRIBUTEDUSAGE` | `VARCHAR2(32767)` |
| `OCI_ATTRIBUTEDCOST` | `VARCHAR2(32767)` |
| `OCI_BACKREFERENCENUMBER` | `VARCHAR2(32767)` |

### `OCI_FOCUS_FAIL_SCAN_CURSOR`

PK `PIPELINE_NAME`. Tracks the current Oracle status-table generation and incremental scan watermark.

| Column | Type |
| --- | --- |
| `PIPELINE_NAME` | `VARCHAR2(128)` |
| `PIPELINE_ID` | `NUMBER` |
| `OPERATION_ID` | `NUMBER` |
| `STATUS_TABLE` | `VARCHAR2(128)` |
| `STATUS_TABLE_CREATED` | `DATE` |
| `GENERATION_NO` | `NUMBER` |
| `LAST_CUTOFF` | `TIMESTAMP WITH TIME ZONE` |
| `LAST_SCAN_AT` | `TIMESTAMP WITH TIME ZONE` |

### `OCI_FOCUS_FAIL_FILE`

**Index:** `OCI_FOCUS_FAIL_FILE_STATE_I` on `(FILE_STATE, PIPELINE_NAME, GENERATION_NO)`.

PK on the three-part file identity. `FILE_STATE` is `NEW`, `IN_PROGRESS`, `FULL`, `PARTIAL`, `MANUAL`, `ERROR`, `EXCLUDED`, `DIAGNOSE`, `DEFERRED`, or `PIPELINE_LOADED`. Index `OCI_FOCUS_FAIL_FILE_STATE_I` supports queue selection.

| Column | Type |
| --- | --- |
| `PIPELINE_NAME` | `VARCHAR2(128)` |
| `GENERATION_NO` | `NUMBER` |
| `SOURCE_NAME_HASH` | `RAW(32)` |
| `SOURCE_NAME` | `VARCHAR2(4000)` |
| `SOURCE_URI` | `VARCHAR2(4000)` |
| `SOURCE_ID` | `NUMBER` |
| `SOURCE_BYTES` | `NUMBER` |
| `SOURCE_CHECKSUM` | `VARCHAR2(128)` |
| `SOURCE_LAST_MODIFIED` | `TIMESTAMP WITH TIME ZONE` |
| `SOURCE_END_TIME` | `TIMESTAMP WITH TIME ZONE` |
| `ERROR_CODE` | `NUMBER` |
| `ERROR_MESSAGE` | `VARCHAR2(4000)` |
| `ROWS_LOADED` | `NUMBER` |
| `FILE_STATE` | `VARCHAR2(20)` |
| `FIRST_SEEN_AT` | `TIMESTAMP WITH TIME ZONE` |

### `OCI_FOCUS_FAIL_SCAN_RUN`

Identity PK. Durable audit of each discovery scan.

| Column | Type |
| --- | --- |
| `RUN_ID` | `NUMBER` |
| `PIPELINE_NAME` | `VARCHAR2(128)` |
| `GENERATION_NO` | `NUMBER` |
| `STATUS_TABLE` | `VARCHAR2(128)` |
| `WINDOW_START` | `TIMESTAMP WITH TIME ZONE` |
| `WINDOW_END` | `TIMESTAMP WITH TIME ZONE` |
| `NEW_FILE_COUNT` | `NUMBER` |
| `COMPLETED_AT` | `TIMESTAMP WITH TIME ZONE` |

### `OCI_FOCUS_REMED_FILE`

**Index:** `OCI_FOCUS_REMED_ONE_ACTIVE` on `(CASE WHEN STATE IN ('COPYING','STAGED','PROCESSING') THEN 1 END)`.

PK/file FK on the three-part identity. `STATE`: `NEW`, `COPYING`, `STAGED`, `PROCESSING`, `FULL`, `PARTIAL`, `ERROR`, `PIPELINE_LOADED`. Unique function-based index `OCI_FOCUS_REMED_ONE_ACTIVE` permits only one active file across all OCI pipelines.

| Column | Type |
| --- | --- |
| `PIPELINE_NAME` | `VARCHAR2(128)` |
| `GENERATION_NO` | `NUMBER` |
| `SOURCE_NAME_HASH` | `RAW(32)` |
| `STATE` | `VARCHAR2(20)` |
| `COPY_OPERATION_ID` | `NUMBER` |
| `COPY_SESSION_SID` | `NUMBER` |
| `COPY_SESSION_SERIAL` | `NUMBER` |
| `STAGED_ROWS` | `NUMBER` |
| `INSERTED_ROWS` | `NUMBER` |
| `MANUAL_ROWS` | `NUMBER` |
| `RESOLVED_ROWS` | `NUMBER` |
| `WAIVED_ROWS` | `NUMBER` |
| `RESOLUTION_COMPLETED_AT` | `TIMESTAMP WITH TIME ZONE` |
| `ERROR_MESSAGE` | `VARCHAR2(4000)` |
| `STARTED_AT` | `TIMESTAMP WITH TIME ZONE` |
| `FINISHED_AT` | `TIMESTAMP WITH TIME ZONE` |

### `OCI_FOCUS_REMED_ROW`

The six-column PK is `(PIPELINE_NAME, GENERATION_NO, SOURCE_NAME_HASH, ORIGINAL_CHARGEPERIODSTART, ORIGINAL_REFERENCE, FINAL_REFERENCE)`. It records the original and file-qualified insert separately for the same source-file key. The file FK references `OCI_FOCUS_REMED_FILE`. Original source evidence is retained for every inserted row, including automatically modified references. This ledger is durable and is not purged by rolling landing retention. A missing landing row for an existing ledger is diagnosed rather than reinserted; authorized retention does not authorize replay.

| Column | Type |
| --- | --- |
| `PIPELINE_NAME` | `VARCHAR2(128)` |
| `GENERATION_NO` | `NUMBER` |
| `SOURCE_NAME_HASH` | `RAW(32)` |
| `ORIGINAL_CHARGEPERIODSTART` | `TIMESTAMP(6)` |
| `ORIGINAL_REFERENCE` | `VARCHAR2(512)` |
| `FINAL_REFERENCE` | `VARCHAR2(512)` |
| `OUTCOME` | `VARCHAR2(20)` — `INSERTED` or `REKEYED` |
| `RAW_ROW_JSON` | `CLOB`, JSON checked, all original source values for the selected format |
| `CREATED_AT` | `TIMESTAMP WITH TIME ZONE` |

### `OCI_FOCUS_REMED_MANUAL`

**Index:** `OCI_FOCUS_REMED_MANUAL_PENDING_I` on `(RESOLUTION_STATUS, CREATED_AT, MANUAL_ID)`.

Identity PK and unique `(file identity, STAGE_ROWID)`. Pending index on `(RESOLUTION_STATUS, CREATED_AT, MANUAL_ID)`. `RESOLUTION_STATUS`: `PENDING`, `INSERTED`, `ACCEPTED_EXISTING`, `WAIVED`.

| Column | Type |
| --- | --- |
| `MANUAL_ID` | `NUMBER` |
| `PIPELINE_NAME` | `VARCHAR2(128)` |
| `GENERATION_NO` | `NUMBER` |
| `SOURCE_NAME_HASH` | `RAW(32)` |
| `STAGE_ROWID` | `VARCHAR2(30)` |
| `ERROR_CODE` | `NUMBER` |
| `ERROR_MESSAGE` | `VARCHAR2(4000)` |
| `RAW_ROW_JSON` | `CLOB` |
| `CREATED_AT` | `TIMESTAMP WITH TIME ZONE` |
| `RESOLUTION_STATUS` | `VARCHAR2(20)` |
| `RESOLVED_AT` | `TIMESTAMP WITH TIME ZONE` |
| `RESOLVED_BY` | `VARCHAR2(128)` |
| `RESOLUTION_NOTE` | `VARCHAR2(4000)` |
| `RESOLVED_CHARGEPERIODSTART` | `TIMESTAMP(6)` |
| `RESOLVED_OCI_REFERENCENUMBER` | `VARCHAR2(512)` |

### `OCI_FOCUS_REMED_RUN`

Identity PK. Per-pipeline worker invocation counters.

| Column | Type |
| --- | --- |
| `RUN_ID` | `NUMBER` |
| `PIPELINE_NAME` | `VARCHAR2(128)` |
| `STARTED_AT` | `TIMESTAMP WITH TIME ZONE` |
| `FINISHED_AT` | `TIMESTAMP WITH TIME ZONE` |
| `FILES_FULL` | `NUMBER` |
| `FILES_PARTIAL` | `NUMBER` |
| `FILES_ERROR` | `NUMBER` |
| `ERROR_MESSAGE` | `VARCHAR2(4000)` |

### `OCI_FOCUS_COPY_RECOVERY`

**Index:** `OCI_FOCUS_COPY_RECOVERY_FILE_I` on `(PIPELINE_NAME, GENERATION_NO, SOURCE_NAME_HASH, DECISION)`.

Identity PK; file lookup index. Audits automatic decisions `REQUEUED` or `STAGED` after interrupted COPY_DATA.

| Column | Type |
| --- | --- |
| `RECOVERY_ID` | `NUMBER` |
| `PIPELINE_NAME` | `VARCHAR2(128)` |
| `GENERATION_NO` | `NUMBER` |
| `SOURCE_NAME_HASH` | `RAW(32)` |
| `COPY_OPERATION_ID` | `NUMBER` |
| `DECISION` | `VARCHAR2(20)` |
| `STAGE_ROWS` | `NUMBER` |
| `RECOVERED_AT` | `TIMESTAMP WITH TIME ZONE` |
| `REASON` | `VARCHAR2(4000)` |

### `OCI_FOCUS_REMED_TARGET_CONFIG`

PK `TARGET_TABLE`. Exactly one enabled approved target initially: `OCI_FOCUS_REPORTS`.

| Column | Type |
| --- | --- |
| `TARGET_TABLE` | `VARCHAR2(128)` |
| `ENABLED` | `CHAR(1)` |
| `UPDATED_AT` | `TIMESTAMP WITH TIME ZONE` |

### `OCI_FOCUS_RETENTION_CONFIG`

| Column | Oracle definition |
| --- | --- |
| `CONFIG_ID` | `NUMBER(1) PRIMARY KEY CHECK (CONFIG_ID=1)` |
| `KEEP_MONTHS` | `NUMBER DEFAULT 24 NOT NULL CHECK (KEEP_MONTHS>=12 AND KEEP_MONTHS=TRUNC(KEEP_MONTHS))` |

### `OCI_FOCUS_RETENTION_RUN`

| Column | Oracle definition |
| --- | --- |
| `RUN_ID` | `NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY` |
| `STARTED_AT` | `TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL` |
| `FINISHED_AT` | `TIMESTAMP WITH TIME ZONE` |
| `KEEP_MONTHS` | `NUMBER NOT NULL` |
| `CUTOFF_UTC` | `TIMESTAMP(6) NOT NULL` |
| `PREVIEW_ONLY` | `NUMBER(1) NOT NULL CHECK (PREVIEW_ONLY IN (0,1))` |
| `STATUS` | `VARCHAR2(16) NOT NULL CHECK (STATUS IN ('RUNNING','PREVIEW','COMPLETED','NO_DATA','BLOCKED','FAILED'))` |
| `ROWS_ELIGIBLE` | `NUMBER DEFAULT 0 NOT NULL` |
| `ROWS_DELETED` | `NUMBER DEFAULT 0 NOT NULL` |
| `MESSAGE` | `VARCHAR2(4000)` |

### `OCI_FOCUS_RETENTION_MONTH`

**Primary key:** `(RUN_ID, MONTH_START_UTC)` identifies one month within a retention invocation.

| Column | Oracle definition |
| --- | --- |
| `RUN_ID` | `NUMBER REFERENCES OCI_FOCUS_RETENTION_RUN(RUN_ID)` |
| `MONTH_START_UTC` | `DATE NOT NULL` |
| `ROWS_ELIGIBLE` | `NUMBER NOT NULL` |
| `ROWS_DELETED` | `NUMBER DEFAULT 0 NOT NULL` |
| `COMMITTED_AT` | `TIMESTAMP WITH TIME ZONE` |

## Routines and runtime state

### `OCI_FOCUS_SOURCE_PREFIX`

`OCI_FOCUS_SOURCE_PREFIX(location)`

Extracts the fixed Object Storage prefix before the pipeline location's wildcard or regex; rejects malformed locations.

### `OCI_FOCUS_FILL_SOURCE_URIS`

`OCI_FOCUS_FILL_SOURCE_URIS(pipeline_name)`

Completes queued file URIs from the pipeline's fixed source prefix; validates source names before updating the owner queue.

### `OCI_FOCUS_DISCOVER_FAILURES`

`OCI_FOCUS_DISCOVER_FAILURES(pipeline_name, overlap_minutes, settle_minutes)`

Reads the pipeline's Oracle-owned status table incrementally, tracks a reset as a new generation, queues new `FAILED` files, and audits the scan. Oracle metadata is read only.

### `OCI_FOCUS_REMED_MUTEX`

`OCI_FOCUS_REMED_MUTEX.ENTER/LEAVE`

Serializes the single shared stage and remediation worker across all OCI pipelines.

### `OCI_FOCUS_REMED_NUMBER`

`OCI_FOCUS_REMED_NUMBER(value)`

Converts one raw decimal field using explicit decimal characters.

### `OCI_FOCUS_REMED_TIMESTAMP`

`OCI_FOCUS_REMED_TIMESTAMP(value)`

Converts UTC ISO 8601 minute, second or fractional-second forms to a UTC `TIMESTAMP` for every period field.

### `OCI_FOCUS_REMED_ROW_API`

Internal `AUTHID DEFINER` package. Callers hold `OCI_FOCUS_REMED_MUTEX`. `INSERT_ROW` has no autonomous transaction or commit; its caller commits the complete row outcome. The wait checkpoint commits only queue diagnostics between row transactions, before sleeping, with no pending landing or stage mutation. `CLASSIFY(code, message)` applies a conservative allowlist. `CHECK_FILE(pipeline, generation, hash, state OUT)` validates current pipeline ID, operation, status-table creation and generation before reading an exact source name. `CHECK_FILE_WITH_WAIT` wraps the same eligibility check with the bounded per-row transient-state wait; discovery and initial admission continue to use immediate `CHECK_FILE`. `REFRESH_FILES(pipeline)` rechecks outstanding tracking and safely requeues proven inactive failed copies. `INSERT_ROW(target, pipeline, generation, hash, stage_rowid)` inserts or reconciles one staged row and writes provenance. Conversion functions keep their existing decimal and UTC semantics.

The first attempt uses the original reference. Only `ORA-00001` naming the exact owner-qualified `OCI_FOCUS_REPORTS_PK` permits a second insert with `original_reference || '~' || RAWTOHEX(SOURCE_NAME_HASH)`. The suffix is always the same complete 64-character SHA256 of `SOURCE_NAME`, never a content hash or retry counter. The result must fit both 512 characters and 512 bytes; otherwise the original row goes to manual review without truncation. The retry repeats the complete conversion/insert, so resolving the PK cannot conceal another format, JSON, length or constraint failure. Another unique constraint never enables this rewrite.

The same decision applies to both native source formats. The complete raw staged row (all 49 or 53 fields, including the original tags text) is compared with every successful provenance row for the same file identity and original PK. An identical staged occurrence is sent to manual review (`-20877`). If the content differs, insertion is attempted with the original key, then with the deterministic file-qualified reference on an exact landing-PK conflict. A third distinct occurrence is sent to manual review when that qualified key is occupied (`-20873`); no extra suffix is invented. Rows from different files retain the existing file-qualified behavior. A recorded provenance row whose landing key is missing remains a diagnostic error, not permission to replay source data. A committed success removes its staged row in the same transaction as landing, provenance and counters. Recovery therefore processes only remaining staged occurrences: a failed transaction rolls back all four changes and can be retried without manufacturing a second row. Identical pending occurrences are real source duplicates, not successful-row retries. A provenance write failure retains the stage and defers the attempt after rolling back the landing insert. The operator's existing manual procedure remains the audit for manual outcomes; this API does not automatically replay pending manual rows.

#### Admission and diagnostic states

| Evidence from the current Oracle failure | Queue state and action |
| --- | --- |
| Recognized conversion, format, length or integrity error | `NEW`; eligible for one-file staging and per-row handling. |
| Credential, permission, missing/invalid source, connection or HTTP access/service error | `EXCLUDED`; no data load, retained in report and checked again. |
| Generic reject-limit/external-table wrapper or unknown error without attributable evidence | `DIAGNOSE`; inspect log/bad metadata, no assumed data cause. |
| `RUNNING`, `PENDING`, missing/ambiguous metadata, generation mismatch, unsafe COPY retry | `DEFERRED`; no insert, reevaluate on later coordinator runs. |
| Exact source currently `COMPLETED` | `PIPELINE_LOADED`; close without remediation insertion or counting it as `FULL`. |

The data allowlist is `ORA-00001`, `01400`, `01438`, `01722`, `01830`, `01840`, `01841`, `01843`, `01847`, `01849`, `01850`, `01851`, `01858`, `01859`, `01861`, `01862`, `02290`, `02291`, `02292`, `12899`, `40441`, `40597`, and `KUP-04021/04023/04025/04026`. Operational evidence takes precedence: `ORA-01017/01031/12154`, the `125xx` connection family, `20004/20010/20011/20025`, `20401/20403/20404`, and `20450` through `20499`. All unlisted failures remain diagnostic rather than data-admitted, including an unlisted accompanying error beside a recognized data code. Only generic `ORA-06512/12801/20000/20003/29913/30653` stack, parallel and load wrappers may accompany an admitted data error. The row loop also recognizes its own unsupported-timestamp, qualified-reference overflow and provenance-conflict errors for manual review.

`ORA-20003`, `ORA-30653` and `ORA-29913` alone are inconclusive. The pipeline operation identifies its log and bad tables through `USER_LOAD_OPERATIONS`. Automatic evidence use requires an exact structured source-name column (`NAME`, `FILE_NAME`, `FILENAME`, or `SOURCE_NAME`) and a structured error field (`ERROR_MESSAGE` or `ERROR_TEXT`); it scans attributable entries with operational precedence. Unstructured shared log text, raw bad CSV values, inaccessible/missing diagnostics or layouts without these fields cannot establish a per-file cause. The file remains `DIAGNOSE` with diagnostic table names or a diagnostic-read reason for operator investigation. Reporting includes the last check, cause and all outstanding-state counts, with bounded detail plus a full-list query.

#### Operating premises and runtime acceptance

This is a fresh-installation contract, with no upgrade or migration scripts. Each object name/path identifies one immutable object in its configured origin: no renamed copies, replacements or pipeline resets occur in normal operation. The provider supplies uniqueness of the reference within a CSV, but no guaranteed cross-file business key. A row from another file is valid even when all 49 values equal an existing row; content equality never blocks it or requires approval.

The accepted premise is that a failed pipeline load rolls back the entire file. This premise still requires runtime verification in the target ADB; local static checks do not establish it. Deterministic data failures remain reproducible while the file, configuration and causative data are unchanged, constraining a concurrent pipeline retry. The product mutex serializes our entry points, including manual resolution, but does not lock Oracle's pipeline. Oracle can retry failed files twice on later pipeline runs; there is no public exhausted state or retry counter. Neither a two-hour wait nor poll counting proves exclusion. The pipeline is not automatically stopped.

If Oracle becomes `COMPLETED` before any remediation outcome, recovery closes `PIPELINE_LOADED` and removes the now-unneeded stage only after COPY/session reconciliation. Completion after committed remediation outcomes is inconsistent with these premises: recovery retains remaining stage and reports `DIAGNOSE` for provenance reconciliation. An interrupted file otherwise resumes only its remaining stage rows after count reconciliation. A nonparseable CSV stays a COPY failure; no row-level bypass is attempted.

Target-ADB acceptance must cover PL/SQL compilation and inventory gates, the full-file rollback premise, Oracle status/log layouts, original and qualified inserts, a row with both conversion and PK errors, two files with identical content, 512-byte boundaries, interrupted row/COPY recovery, access repair, and concurrent pipeline/worker behavior. No ADB execution is implied by this design.

References: [Oracle pipeline monitoring and retries](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/pipelines-monitor.html), [DBMS_CLOUD exceptions](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/dbms-cloud-exceptions.html), [unique-constraint diagnostics](https://docs.oracle.com/en/error-help/db/ora-00001/), [column-length diagnostics](https://docs.oracle.com/en/error-help/db/ora-12899/), [external-table format diagnostics](https://docs.oracle.com/html/E10880_02/kupus.htm), and [format options, including default rejectlimit 0](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/format-options.html). Pipeline format and reject limit are unchanged.

### `OCI_FOCUS_REMEDIATE_FILES`

`OCI_FOCUS_REMEDIATE_FILES(pipeline_name, max_files, source_name)`

Processes up to 2000 queued failed files for one pipeline, one file at a time. `COPY_DATA` fills the shared stage; each row is inserted into landing or recorded for manual resolution, through the shared row API with provenance, a durable counter and stage deletion. Optional source name narrows an operator diagnostic.

### `OCI_FOCUS_COPY_RECOVERY_DECIDE`

`OCI_FOCUS_COPY_RECOVERY_DECIDE(...)`

Pure decision function over stage, ledger, COPY operation, and session evidence. Returns `STAGED`, `REQUEUE`, or `BLOCK`; ambiguous evidence blocks automatic action.

### `OCI_FOCUS_RECOVER_COPYING`

`OCI_FOCUS_RECOVER_COPYING(action OUT)`

Applies a safe interrupted-COPY decision, audits it in `OCI_FOCUS_COPY_RECOVERY`, and leaves an unsupported state for investigation.

### `OCI_FOCUS_RECOVER_ACTIVE_FILE`

Called before processing another file; resumes a staged or processing file at its remaining rows and delegates an interrupted COPY to the evidence check.

### `OCI_FOCUS_RESOLVE_MANUAL_ROW`

`OCI_FOCUS_RESOLVE_MANUAL_ROW(...)`

The operator records `INSERTED` after inserting a distinct charge or `ACCEPTED_EXISTING` after confirming an existing charge. Both actions verify the final landing key. `WAIVED` records an approved exception without a landing key. Each resolution requires a note. The [manual row resolution workflow](../deployment/database-installation/maintenance-and-diagnostics.md#manual-row-resolution) shows how to retrieve the original row, find reference variants, and prepare the insert.

### `OCI_FOCUS_GET_INGESTION_REPORT`

`OCI_FOCUS_GET_INGESTION_REPORT(report OUT, since)`

Builds an on-demand CLOB with Oracle pipeline status, product remediation results, and outstanding manual rows; does not send email.

### `OCI_FOCUS_CORE_API`

`OCI_FOCUS_CORE_API.RUN/REPORT`

Provider-neutral Module 01 entry points. `RUN` discovers failures across eligible OCI pipelines before processing their queues and writes per-pipeline core results. `REPORT` returns the provider section of the combined daily report.

`FINOPS_CORE_DAILY` is the only daily coordinator job for all registered providers. OCI creates no separate remediation Scheduler job. Oracle's `PIPELINE$<id>` jobs are created by `DBMS_CLOUD_PIPELINE` for each started source pipeline; stopping one pipeline does not delete the product's failed-file queue or the common coordinator.

Outcomes are recorded in `FINOPS_CORE_RUN`, `FINOPS_CORE_PROVIDER_RUN`, `FINOPS_CORE_PIPELINE_RUN`, `OCI_FOCUS_FAIL_FILE` and `OCI_FOCUS_REMED_MANUAL`. `FINOPS_CORE_REPORT(NULL)` reads the latest audit hierarchy and provider status without starting reconciliation or sending email. Structural availability, file processing and row remediation are distinct states.

### `OCI_FOCUS_RETENTION_API`

| Entry point | Contract |
| --- | --- |
| `OCI_FOCUS_RETENTION_API.SET_POLICY(P_KEEP_MONTHS)` | Changes the stored policy without deleting rows or enabling the job. |
| `OCI_FOCUS_RETENTION_API.RUN(P_KEEP_MONTHS, P_PREVIEW_ONLY)` | Uses the stored policy unless overridden. `P_PREVIEW_ONLY=1` is the default and records audit counts without deletion; `0` deletes eligible months. |
| `OCI_FOCUS_RETENTION_API.RUN_SCHEDULED` | Executes non-preview retention using the stored policy. |

### `OCI_FOCUS_RETENTION_MONTHLY`

The job is disabled by default and calls `RUN_SCHEDULED` on day 1 at 03:30 in the shared time zone. Enabling it opts into recurring deletion.

## Pending work

- Provide an add-on procedure for creating additional pipelines after the
  initial installation, using the supported ingestion configuration and existing
  coordinator/remediation integration. This procedure is not implemented yet;
  the current annual creation script is installation-only. Manually created
  diagnostic pipelines used during development are not a new installation flow.
