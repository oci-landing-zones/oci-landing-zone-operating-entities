# Module 03 / OAC — OCI FOCUS cost detail

## Purpose

This module publishes a stable database interface for an OAC cost-detail dataset. Its materialized view and tag-column contract are defined here; OAC connections, datasets, and workbooks are separate service assets. The [installation guide](../deployment/database-installation/README.md) provides the deployment and verification sequence.

## Execution flow

```mermaid
flowchart LR
  A[OCI_FOCUS_REPORTS] --> L[MV log]
  A --> B[OAC_OCI_FOCUS_COST_DETAIL_API]
  P[OCI_TAG_PROFILE_SELECTION] --> B
  I[OCI_TAG_PROFILE_ITEM] --> B
  B --> M[Versioned cost-detail MV]
  M --> S[OAC_OCI_FOCUS_COST_DETAIL synonym]
  B --> R[OAC_OCI_FOCUS_COST_DETAIL_RUN]
  B --> C[OAC_OCI_FOCUS_COST_DETAIL_TAG_COLUMN]
  S --> V[OAC_OCI_FOCUS_TAG_SLOT_V]
  C --> V
  G[Initial load gate] --> B
  G --> J[Two-hour FAST refresh job]
```

## How it works

Initial population builds an empty, deferred MV with COMPLETE refresh before the year pipelines start. The temporary initial-load gate waits for each pipeline's first successful run and for pending/running files to clear. A verified FAST refresh then enables recurring refresh and completes the gate.

Later profile changes produce separate candidates. A validated candidate is `READY` until explicit publication selects its `RUN_ID`; the existing synonym remains available while that candidate builds. Failed candidates and older published versions are retained without automatic purge.

The refresher follows the published synonym, skips an unpopulated MV and compiles `NEEDS_COMPILE` before FAST refresh. It does not change profiles or fall back automatically to COMPLETE refresh. Build and refresh share a non-waiting lock.

Initial publication can briefly expose a `READY` build before its audit reaches `COMPLETE`. Recovery finalizes a published READY build, marks an unpublished READY build without a recorded row count `ERROR` and leaves validated READY candidates available for explicit publication.

## Scope and dependencies

The module requires the OCI landing, an active reporting profile, Module 00 reporting privileges and FAST-refresh eligibility. Ingestion-owned retention changes the landing; its deletes reach reporting through the MV log and a later successful FAST refresh. DELETE propagation requires `REFRESH_FAST_AFTER_ONETAB_DML` capability.

A custom-source rebuild can use another local landing table with either supported native layout. It uses the same common-field projection and selected tag slots as the main builder, and validates a separate READY candidate before publication. Arbitrary scalar structures are rejected. `SOURCE_TABLE` in the build audit identifies that source. Source-table requirements and procedures are in the [maintenance guide](../deployment/database-installation/maintenance-and-diagnostics.md#rebuild-and-publish-the-oac-cost-detail-mv).

## Capacity considerations

Storage covers the landing, MV, MV log, indexes and temporary build workspace. Initial population uses an empty landing; later candidates scan populated data. Builds and FAST refreshes use parallel degree 8.

Tag-value extraction and OAC builds have independent locks and can compete for capacity. Long scans need a consistent snapshot and sufficient UNDO; `ORA-01555` represents a failed build, not a published candidate. The validated synonym target remains available while a replacement is incomplete. Diagnosis procedures are in the [maintenance guide](../deployment/database-installation/maintenance-and-diagnostics.md#oac-build-capacity-and-failures).

## Entity relationships

![OAC cost-detail entity relationship diagram](diagrams/03-oac-cost-detail.svg)

[Open the full-size ERD](diagrams/03-oac-cost-detail.svg). The only declared FK within this module links `OAC_OCI_FOCUS_COST_DETAIL_TAG_COLUMN.RUN_ID` to `OAC_OCI_FOCUS_COST_DETAIL_RUN.RUN_ID`. Other arrows represent logical links among the source profile, versioned MV, published synonym and tag labels. Profile-table foreign keys belong to the [tag catalog model](02-oci-tags.md#entity-relationships).

## Created objects

| Object | Type | Purpose |
| --- | --- | --- |
| [MV log on OCI_FOCUS_REPORTS](#mv-log-on-oci_focus_reports) | Materialized view log | Tracks source changes for FAST refresh. |
| [MV_CAPABILITIES_TABLE](#mv_capabilities_table) | Table | Stores `DBMS_MVIEW.EXPLAIN_MVIEW` diagnostics |
| [OAC_OCI_FOCUS_COST_DETAIL_RUN](#oac_oci_focus_cost_detail_run) | Table | Audit for builds and refreshes |
| [OAC_OCI_FOCUS_COST_DETAIL_TAG_COLUMN](#oac_oci_focus_cost_detail_tag_column) | Table | Frozen tag-column contract for a build |
| [OAC_OCI_FOCUS_COST_DETAIL_LOAD_GATE](#oac_oci_focus_cost_detail_load_gate) | Table | Initial-load state machine |
| [OAC_OCI_FOCUS_TAG_SLOT_V](#published-tag-labels) | View | OAC label and slot lookup for the published MV |
| [OAC_OCI_FOCUS_COST_DETAIL_API](#oac_oci_focus_cost_detail_api) | Package and body | Builds, publishes and refreshes the reporting MV. |
| [OAC_OCI_FOCUS_COST_DETAIL_REBUILD](#oac_oci_focus_cost_detail_rebuild) | Procedure (on-demand maintenance) | Builds a replacement MV candidate from a chosen landing table. |
| [OAC_OCI_FOCUS_COST_DETAIL_MV_V<n>](#published-cost-interface) | Materialized view | Initially empty MV, then populated published MV or later candidate |
| [OAC_OCI_FOCUS_COST_DETAIL](#published-cost-interface) | Synonym | Stable consumer name |
| [OAC_OCI_FOCUS_COST_DETAIL_INITIAL_LOAD_GATE](#oac_oci_focus_cost_detail_initial_load_gate) | Scheduler job | Monitors initial pipeline catch-up |
| [OAC_OCI_FOCUS_COST_DETAIL_REFRESH_2H](#oac_oci_focus_cost_detail_refresh_2h) | Scheduler job | Refreshes the published MV |
| [OAC_OCI_FOCUS_COST_DETAIL_INITIAL_BUILD](#oac_oci_focus_cost_detail_initial_build) | Scheduler job | Populates the first MV in the background |
| [OAC_OCI_FOCUS_COST_DETAIL_GATE_STOP](#oac_oci_focus_cost_detail_gate_stop) | Scheduler job | Stops the completed load monitor |

## Table columns and Oracle types

### `MV_CAPABILITIES_TABLE`

| Column | Type |
| --- | --- |
| `STATEMENT_ID` | `VARCHAR2(30)` |
| `MVOWNER` | `VARCHAR2(128)` |
| `MVNAME` | `VARCHAR2(128)` |
| `CAPABILITY_NAME` | `VARCHAR2(30)` |
| `POSSIBLE` | `CHAR(1)` |
| `RELATED_TEXT` | `VARCHAR2(2000)` |
| `RELATED_NUM` | `NUMBER` |
| `MSGNO` | `INTEGER` |
| `MSGTXT` | `VARCHAR2(2000)` |
| `SEQ` | `NUMBER` |

### `OAC_OCI_FOCUS_COST_DETAIL_RUN`

**Key:** `RUN_ID` is the primary key of the build/refresh audit.

| Column | Type |
| --- | --- |
| `RUN_ID` | `NUMBER` |
| `RUN_KIND` | `VARCHAR2(10)` |
| `STATUS` | `VARCHAR2(12)` |
| `MV_NAME` | `VARCHAR2(128)` |
| `PROFILE_NAME` | `VARCHAR2(128)` |
| `PROFILE_VERSION` | `NUMBER(8)` |
| `TAG_COLUMNS` | `NUMBER` |
| `MV_ROWS` | `NUMBER` |
| `STARTED_AT` | `TIMESTAMP(6) WITH TIME ZONE` |
| `FINISHED_AT` | `TIMESTAMP(6) WITH TIME ZONE` |
| `ERROR_CODE` | `NUMBER` |
| `ERROR_MESSAGE` | `VARCHAR2(4000)` |

### `OAC_OCI_FOCUS_COST_DETAIL_TAG_COLUMN`

**Keys:** primary key `(RUN_ID, DISPLAY_ORDER)`, unique `(RUN_ID, MV_COLUMN_NAME)` and a foreign key from `RUN_ID` to the build audit.

| Column | Type |
| --- | --- |
| `RUN_ID` | `NUMBER` |
| `DISPLAY_ORDER` | `NUMBER(4)` |
| `LOGICAL_TAG_NAME` | `VARCHAR2(256)` |
| `MV_COLUMN_NAME` | `VARCHAR2(128)` |
| `TAG_NAMESPACE_ID` | `VARCHAR2(255)` |
| `TAG_NAME` | `VARCHAR2(100)` |

### `OAC_OCI_FOCUS_COST_DETAIL_LOAD_GATE`

**Key:** `GATE_ID` is the singleton primary key.

| Column | Type |
| --- | --- |
| `GATE_ID` | `NUMBER` |
| `STATUS` | `VARCHAR2(14)` |
| `PIPELINES_STARTED_AT` | `TIMESTAMP WITH TIME ZONE` |
| `LAST_CHECK_AT` | `TIMESTAMP WITH TIME ZONE` |
| `FAILED_PIPELINES` | `NUMBER` |
| `ERROR_MESSAGE` | `VARCHAR2(4000)` |
| `UPDATED_AT` | `TIMESTAMP WITH TIME ZONE` |

## Reporting objects

### Published cost interface

`OAC_OCI_FOCUS_COST_DETAIL` is the stable private synonym for the published `OAC_OCI_FOCUS_COST_DETAIL_MV_V<n>`. Each MV has monthly interval partitions by `CHARGEPERIODSTART` and `BUILD DEFERRED REFRESH FAST ON DEMAND` storage. It projects all landing rows without a date filter: 53 common scalar fields plus `TAG_1` through the selected profile's highest reserved slot.

Values come from `JSON_VALUE` on the original flat `<namespace name>.<tag name>` key; missing, non-scalar or retired values are typed `NULL`. The [tag-profile contract](02-oci-tags.md#reporting-column-contract) defines identity, slot retention and profile changes. There is no fixed ten-tag limit: the ceiling is the builder's SQL-size check and the profile's four-digit slot number.

A populated `STALE` MV remains queryable but excludes later landing commits until a successful refresh. Object validity, source coverage and reporting freshness are separate states.

### Common source projection

The builder reads the installed `OCI_FOCUS_REPORTS` structure on every initial build and profile rebuild. It accepts either native OCI FOCUS 1.0 layout (49 or 53 columns), and parses the generated SELECT before creating a candidate. Required source fields must exist with their documented SQL types; incompatible fields are rejected before candidate creation. Both layouts publish the same 53 fixed columns, in the order below, followed by the selected profile's `TAG_n` slots. The raw `TAGS` JSON is used for extraction and is not included in the MV.

The first 48 output names retain the original scalar reporting contract; five additional fields follow them. In the 49-column layout those five fields are typed NULLs. In the 53-column layout `CHARGESUBCATEGORY` is a typed NULL: it is not equivalent to `CHARGECLASS`, which is preserved separately. Renamed source fields use explicit aliases. Numeric values and timestamps are projected without conversion.

| Position | Output column | SQL type | 49-column source | 53-column source |
| --- | --- | --- | --- | --- |
| 1 | `AVAILABILITYZONE` | `VARCHAR2(100)` | `AVAILABILITYZONE` | `AVAILABILITYZONE` |
| 2 | `BILLEDCOST` | `NUMBER` | `BILLEDCOST` | `BILLEDCOST` |
| 3 | `BILLINGACCOUNTID` | `VARCHAR2(256)` | `BILLINGACCOUNTID` | `BILLINGACCOUNTID` |
| 4 | `BILLINGACCOUNTNAME` | `VARCHAR2(512)` | `BILLINGACCOUNTNAME` | `BILLINGACCOUNTNAME` |
| 5 | `BILLINGCURRENCY` | `VARCHAR2(10)` | `BILLINGCURRENCY` | `BILLINGCURRENCY` |
| 6 | `BILLINGPERIODEND` | `TIMESTAMP(6)` | `BILLINGPERIODEND` | `BILLINGPERIODEND` |
| 7 | `BILLINGPERIODSTART` | `TIMESTAMP(6)` | `BILLINGPERIODSTART` | `BILLINGPERIODSTART` |
| 8 | `CHARGECATEGORY` | `VARCHAR2(100)` | `CHARGECATEGORY` | `CHARGECATEGORY` |
| 9 | `CHARGEDESCRIPTION` | `VARCHAR2(4000)` | `CHARGEDESCRIPTION` | `CHARGEDESCRIPTION` |
| 10 | `CHARGEFREQUENCY` | `VARCHAR2(100)` | `CHARGEFREQUENCY` | `CHARGEFREQUENCY` |
| 11 | `CHARGEPERIODEND` | `TIMESTAMP(6)` | `CHARGEPERIODEND` | `CHARGEPERIODEND` |
| 12 | `CHARGEPERIODSTART` | `TIMESTAMP(6)` | `CHARGEPERIODSTART` | `CHARGEPERIODSTART` |
| 13 | `CHARGESUBCATEGORY` | `VARCHAR2(100)` | `CHARGESUBCATEGORY` | typed NULL |
| 14 | `COMMITMENTDISCOUNTCATEGORY` | `VARCHAR2(100)` | `COMMITMENTDISCOUNTCATEGORY` | `COMMITMENTDISCOUNTCATEGORY` |
| 15 | `COMMITMENTDISCOUNTID` | `VARCHAR2(256)` | `COMMITMENTDISCOUNTID` | `COMMITMENTDISCOUNTID` |
| 16 | `COMMITMENTDISCOUNTNAME` | `VARCHAR2(512)` | `COMMITMENTDISCOUNTNAME` | `COMMITMENTDISCOUNTNAME` |
| 17 | `COMMITMENTDISCOUNTTYPE` | `VARCHAR2(100)` | `COMMITMENTDISCOUNTTYPE` | `COMMITMENTDISCOUNTTYPE` |
| 18 | `EFFECTIVECOST` | `NUMBER` | `EFFECTIVECOST` | `EFFECTIVECOST` |
| 19 | `INVOICEISSUER` | `VARCHAR2(256)` | `INVOICEISSUER` | `INVOICEISSUERNAME` |
| 20 | `LISTCOST` | `NUMBER` | `LISTCOST` | `LISTCOST` |
| 21 | `LISTUNITPRICE` | `NUMBER` | `LISTUNITPRICE` | `LISTUNITPRICE` |
| 22 | `PRICINGCATEGORY` | `VARCHAR2(100)` | `PRICINGCATEGORY` | `PRICINGCATEGORY` |
| 23 | `PRICINGQUANTITY` | `NUMBER` | `PRICINGQUANTITY` | `PRICINGQUANTITY` |
| 24 | `PRICINGUNIT` | `VARCHAR2(100)` | `PRICINGUNIT` | `PRICINGUNIT` |
| 25 | `PROVIDER` | `VARCHAR2(100)` | `PROVIDER` | `PROVIDERNAME` |
| 26 | `PUBLISHER` | `VARCHAR2(256)` | `PUBLISHER` | `PUBLISHERNAME` |
| 27 | `REGION` | `VARCHAR2(100)` | `REGION` | `REGIONID` |
| 28 | `RESOURCEID` | `VARCHAR2(1500)` | `RESOURCEID` | `RESOURCEID` |
| 29 | `RESOURCENAME` | `VARCHAR2(1500)` | `RESOURCENAME` | `RESOURCENAME` |
| 30 | `RESOURCETYPE` | `VARCHAR2(512)` | `RESOURCETYPE` | `RESOURCETYPE` |
| 31 | `SERVICECATEGORY` | `VARCHAR2(512)` | `SERVICECATEGORY` | `SERVICECATEGORY` |
| 32 | `SERVICENAME` | `VARCHAR2(512)` | `SERVICENAME` | `SERVICENAME` |
| 33 | `SKUID` | `VARCHAR2(512)` | `SKUID` | `SKUID` |
| 34 | `SKUPRICEID` | `VARCHAR2(512)` | `SKUPRICEID` | `SKUPRICEID` |
| 35 | `SUBACCOUNTID` | `VARCHAR2(512)` | `SUBACCOUNTID` | `SUBACCOUNTID` |
| 36 | `SUBACCOUNTNAME` | `VARCHAR2(512)` | `SUBACCOUNTNAME` | `SUBACCOUNTNAME` |
| 37 | `USAGEQUANTITY` | `NUMBER` | `USAGEQUANTITY` | `CONSUMEDQUANTITY` |
| 38 | `USAGEUNIT` | `VARCHAR2(100)` | `USAGEUNIT` | `CONSUMEDUNIT` |
| 39 | `OCI_REFERENCENUMBER` | `VARCHAR2(512)` | `OCI_REFERENCENUMBER` | `X_REFERENCENUMBER` |
| 40 | `OCI_COMPARTMENTID` | `VARCHAR2(1500)` | `OCI_COMPARTMENTID` | `X_COMPARTMENTID` |
| 41 | `OCI_COMPARTMENTNAME` | `VARCHAR2(512)` | `OCI_COMPARTMENTNAME` | `X_COMPARTMENTNAME` |
| 42 | `OCI_OVERAGEFLAG` | `VARCHAR2(10)` | `OCI_OVERAGEFLAG` | `X_OVERAGEFLAG` |
| 43 | `OCI_UNITPRICEOVERAGE` | `NUMBER` | `OCI_UNITPRICEOVERAGE` | `X_UNITPRICEOVERAGE` |
| 44 | `OCI_BILLEDQUANTITYOVERAGE` | `NUMBER` | `OCI_BILLEDQUANTITYOVERAGE` | `X_BILLEDQUANTITYOVERAGE` |
| 45 | `OCI_COSTOVERAGE` | `NUMBER` | `OCI_COSTOVERAGE` | `X_COSTOVERAGE` |
| 46 | `OCI_ATTRIBUTEDUSAGE` | `NUMBER` | `OCI_ATTRIBUTEDUSAGE` | `X_ATTRIBUTEDUSAGE` |
| 47 | `OCI_ATTRIBUTEDCOST` | `NUMBER` | `OCI_ATTRIBUTEDCOST` | `X_ATTRIBUTEDCOST` |
| 48 | `OCI_BACKREFERENCENUMBER` | `VARCHAR2(512)` | `OCI_BACKREFERENCENUMBER` | `X_BACKREFERENCENUMBER` |
| 49 | `CHARGECLASS` | `VARCHAR2(100)` | typed NULL | `CHARGECLASS` |
| 50 | `COMMITMENTDISCOUNTSTATUS` | `VARCHAR2(100)` | typed NULL | `COMMITMENTDISCOUNTSTATUS` |
| 51 | `CONTRACTEDCOST` | `NUMBER` | typed NULL | `CONTRACTEDCOST` |
| 52 | `CONTRACTEDUNITPRICE` | `NUMBER` | typed NULL | `CONTRACTEDUNITPRICE` |
| 53 | `REGIONNAME` | `VARCHAR2(256)` | typed NULL | `REGIONNAME` |

The fixed field count is independent of the tag selection mode (`NAMESPACE` or `TAG_LIST`). For N reserved profile slots, the MV has 53 + N columns: six slots produce 59 columns, four produce 57. Retired slots remain typed `VARCHAR2(4000)` NULL columns in their reserved positions. Changing the namespace or tag list uses the existing candidate build, validation and explicit/automatic publication workflow; the stable synonym changes only when the candidate is published.

The defining SELECT differs between native layouts; partitioning, the primary-key MV log, initial COMPLETE population, subsequent FAST refresh, and the initial-load gate retain their existing behavior. The verifier checks the fixed column names, order and types, then the ordered tag slots and total count. This contract applies equally to initial installation and later profile-driven rebuilds.

### Published tag labels

`OAC_OCI_FOCUS_TAG_SLOT_V` exposes `MV_NAME`, `PROFILE_NAME`, `PROFILE_VERSION`, `SLOT_NUMBER`, `MV_COLUMN_NAME`, `DISPLAY_LABEL`, `NAMESPACE_NAME`, `TAG_NAME` and `ASSIGNED`. It resolves through the published synonym and its build audit, so a pending profile revision cannot relabel data still served by the old MV. Publication switches values and their label contract together; retired slots remain unassigned.

OAC binds to `MV_COLUMN_NAME` and uses `DISPLAY_LABEL` for meaning. A different profile can change slot meanings or column count; consumer update steps are defined in the [workbook guide](../deployment/oac-configuration/oac-workbook-import.md#after-reporting-profile-changes).

### MV log on `OCI_FOCUS_REPORTS`

The Oracle-maintained log captures primary key, ROWID, SEQUENCE and new values for FAST refresh. Oracle owns its generated `MLOG$` table and the MV's storage/partition indexes. Supporting-table primary and unique constraints provide their own indexes.

## Routines and jobs

### `OAC_OCI_FOCUS_COST_DETAIL_API`

Prepares and populates the first MV, monitors first pipeline catch-up, builds profile candidates, explicitly publishes a reviewed candidate, and refreshes the published MV. `BASE_SELECT(P_SOURCE_TABLE DEFAULT 'OCI_FOCUS_REPORTS') RETURN VARCHAR2` generates the shared fixed-field SELECT for the installed native layout; both build paths append profile tags to it. `BUILD_ACTIVE`, `PUBLISH_READY`, `POPULATE_INITIAL`, `CHECK_INITIAL_LOAD`, `STOP_INITIAL_LOAD_GATE`, `REFRESH_CURRENT`.

### `OAC_OCI_FOCUS_COST_DETAIL_REBUILD`

A `FOCUSPLATFORM`-owned, definer-rights procedure created on demand by the source-table rebuild maintenance script, outside the standard module installation. Its `P_SOURCE_TABLE IN VARCHAR2` input selects a local landing table. It builds and validates a FAST-capable candidate with the selected tag profile under the shared build/refresh lock, recording a `READY` candidate while leaving the published synonym unchanged.

See [rebuild and publish the OAC cost-detail MV](../deployment/database-installation/maintenance-and-diagnostics.md#rebuild-and-publish-the-oac-cost-detail-mv) for the maintenance procedure.

### `OAC_OCI_FOCUS_COST_DETAIL_INITIAL_LOAD_GATE`

Monitors initial pipeline catch-up. Enabled every five minutes only during initial loading; a one-time stop job disables it after success.

### `OAC_OCI_FOCUS_COST_DETAIL_REFRESH_2H`

Refreshes the published MV. Every two hours at minute 30 in the selected installation time zone; disabled until first-load FAST refresh succeeds.

### `OAC_OCI_FOCUS_COST_DETAIL_INITIAL_BUILD`

Populates the first MV in the background. One-time Scheduler job retained for installation history.

### `OAC_OCI_FOCUS_COST_DETAIL_GATE_STOP`

Stops the completed load monitor. One-time, auto-drop Scheduler job.
