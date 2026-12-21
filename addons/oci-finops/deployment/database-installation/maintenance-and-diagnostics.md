# ADB maintenance and diagnostics

Use this guide after schema installation for health checks, ADB restart, optional capacity adjustments and database maintenance. Follow the [Python guide](python-installation.md) for installation and status commands. The SQL procedures below are post-installation maintenance operations.

Diagnostic reports are read-only. Rescheduling, capacity changes, MV rebuilds and retention change database state; run only the procedure required for the task. The retention sections distinguish preview, scheduling and destructive execution.

## Contents

- [Installation inventory and dependencies](#installation-inventory-and-dependencies)
- [Operating state](#operating-state)
- [Filtered module status](#filtered-module-status)
- [SQL maintenance session inputs](#sql-maintenance-session-inputs)
- [Enable, change or disable core notifications](#enable-change-or-disable-core-notifications)
- [Coordinator and notification diagnostics](#coordinator-and-notification-diagnostics)
- [OCI failed files and automatic PK remediation](#oci-failed-files-and-automatic-pk-remediation)
- [Manual row resolution](#manual-row-resolution)
- [Annual OCI FOCUS pipeline](#annual-oci-focus-pipeline)
- [ADB stop and restart windows](#adb-stop-and-restart-windows)
- [Optional defined-tag catch-up capacity](#optional-defined-tag-catch-up-capacity)
- [Rebuild and publish the OAC cost-detail MV](#rebuild-and-publish-the-oac-cost-detail-mv)
- [OAC build capacity and failures](#oac-build-capacity-and-failures)
- [Upgrade an existing tag-name MV to stable slots](#upgrade-an-existing-tag-name-mv-to-stable-slots)
- [Configure and run rolling retention](#configure-and-run-rolling-retention)
- [Purge expired OCI FOCUS landing rows](#purge-expired-oci-focus-landing-rows)

The diagnostic commands in the next three sections do not change the installation. They create no database objects, call no OCI APIs, start no jobs, and never compile or refresh materialized views. Run them as `FOCUSPLATFORM`. An administrator can instead set `CURRENT_SCHEMA=FOCUSPLATFORM` in their own session; the diagnostics use accessible dictionary views scoped to that schema. Dictionary access must cover the whole target schema for a complete inventory.

From the repository's `deployment/database-installation/sql/install` directory:

```sql
@../monitoring/06_module_installation_health.sql
@../monitoring/07_jobs_and_objects_health.sql
@../monitoring/08_oac_materialized_view_health.sql
```

## Installation inventory and dependencies

`06_module_installation_health.sql` uses an explicit manifest of permanent tables, views, routines, packages and recurring jobs for each component. It distinguishes `NOT_INSTALLED`, `PARTIAL`, `INVALID`, `NEEDS_CONFIGURATION`, `CHECK_ERROR`, and `INSTALLED`. Partial and invalid rows list the missing or invalid objects. Configuration checks inspect small metadata/configuration tables, not FOCUS landing rows.

`INSTALLED` means that the listed structural contract and minimum configuration are present. It is not a replacement for each module's detailed installer verifier: it does not validate every column, constraint, privilege, schedule setting, collector definition or source permission. Use the [module verification and background checks](python-installation.md#module-verification-and-background-results) for those checks.

Ingestion also requires a registered OCI provider and at least one yearly FOCUS pipeline. Owners use `USER_CLOUD_PIPELINES`; cross-schema administrators need `DBA_CLOUD_PIPELINES`. Missing dictionary access is reported as a check error, not a successful installation. Runtime state and target/source configuration still need the ingestion verifier. OAC structure is inventoried separately from the validity/freshness of its dynamically named published MV, which is reported by check 08.

The shared foundation and OCI 00 ingestion, OCI 01a FinOps tag profile, and OCI 02 account context form the mandatory OCI baseline. A missing optional component is informational and does not prevent `OCI MANDATORY BASELINE STRUCTURE PASS`. Missing baseline components prevent that marker. OAC installation is reported separately and is not part of the OCI baseline decision.

For each present component, the report checks its actual dependencies against the same inventory. A component may have its own objects installed while a dependency needs attention; those are reported separately. The checks preserve independent installation of source collectors rather than requiring the whole baseline for every extension.

The OCI 02 installer automatically runs this report **after** its own installation and source-result checks. It reports whole-solution completeness without making ingestion or tags prerequisites for Account Context. Findings are nonfatal and do not roll back or reject an otherwise successful Account Context installation. The same report can be rerun manually at any time. It installs no persistent health package or module registry.

## Operating state

`07_jobs_and_objects_health.sql` reports invalid objects, enabled/disabled jobs, schedules, running jobs, latest Scheduler outcomes, and compilation errors. A disabled job can be intentional. A successful Scheduler execution does not establish source coverage or freshness; use each component's source-result report for those questions.

`08_oac_materialized_view_health.sql` identifies the materialized view currently published through the OAC synonym and reports all cost-detail versions independently. It separates object validity, compilation state, data staleness, refresh dates, source DML counters and partition DDL dates. Missing OAC objects produce empty result sets rather than static references to absent application tables.

For time correlation, spool repeated snapshots outside Git before and after an explicitly authorized refresh. `LAST_DDL_TIME` is not a DML timestamp; source modification counters are asynchronous estimates rather than a transaction audit. All snapshot headings specify UTC; dictionary DATE columns have no time-zone information and need the database's time convention when comparing them with zoned Scheduler timestamps. Historical versions need not represent the published interface.

Oracle documents that source DML can produce `NEEDS_COMPILE`, even without structural DDL. The state alone does not establish data corruption. After compilation validity is established, `STALE` means the MV reflects an earlier source state; `UNUSABLE` is a different consistency condition. Compiling revalidates metadata; it does not incorporate new source rows. These diagnostics deliberately perform neither operation. See [Oracle's MV state reference](https://docs.oracle.com/en/database/oracle/oracle-database/26/refrn/ALL_MVIEWS.html) and [Oracle's source-DML explanation](https://asktom.oracle.com/ords/asktom.search?tag=materialized-view-staleness-changes-to-needs-compile-after-dml).

The existing `00_platform_checkpoint.sql` remains an ADMIN-oriented snapshot for an already populated installation. The optional checks above are suitable for installation inventory and incomplete deployments as well.
## Filtered module status

For Python status options and interpretation, use [installation status guide](python-installation.md#verify-installation-and-read-only-status).

SQL wrappers `06_module_installation_health.sql` and `09_selected_module_status.sql` share `internal/module_status_report.sql`. The filtered wrapper requires initialized session parameters with `status_module_ids` and optional `status_detail` (`SHORT` or `LONG`, default LONG). The all-module wrapper initializes its own diagnostic bind. Neither performs repairs or starts jobs; source coverage remains a separate check.

## SQL maintenance session inputs

For a maintenance script that requires inputs, connect as `FOCUSPLATFORM` with SQL*Plus working directory `addons/oci-finops/deployment/database-installation/sql/install`, relative to the checkout root. Initialize once per connection, before assigning values:

```sql
@00_schema/00_set_install_parameters.sql
```

Assign the non-secret fields required by the operation in `fp_install_config`. For a custom-landing MV rebuild, for example:

```sql
BEGIN
  :fp_install_config := TO_CLOB(
    '{"schema_version":1,"source_table":"OCI_FOCUS_REPORTS"}'
  );
END;
/
```

The rebuild helper defaults to `OCI_FOCUS_REPORTS` when `source_table` is omitted. The filtered status wrapper uses `status_module_ids` and optional `status_detail`; use [Python status](python-installation.md#verify-installation-and-read-only-status) for the command-line interface. Do not initialize again after assigning values: the initializer resets the inputs. When combining fields, preserve the ones needed by the current operation. No password belongs in this JSON.

## Enable, change or disable core notifications

Connect as `FOCUSPLATFORM` with SQL*Plus working directory `deployment/database-installation/sql/install`. Enabling requires an existing Notifications topic, a confirmed subscription and ADB publish permission; see the [notification access requirements](../../design/01-common-core.md#finops_core_notify_config--combined-report-destination).

To enable delivery or replace the topic, initialize the [session inputs](#sql-maintenance-session-inputs), then supply the topic and run:

```sql
BEGIN
  :fp_install_config := TO_CLOB(
    '{"schema_version":1,"notifications_topic_ocid":"<TOPIC_OCID>"}'
  );
END;
/
```

Replace `<TOPIC_OCID>` with the intended topic OCID. Then run:

```sql
@01_core/02_enable_finops_core_notifications.sql
```

To disable delivery and clear the stored topic, run the separate operation below. It does not require a topic parameter; setting the parameter to null is not a substitute for this operation on an existing core.

```sql
@01_core/03_disable_finops_core_notifications.sql
```

Both operations preserve the common coordinator job and finish with its verifier. They change configuration without publishing a test email. Use the diagnostics below and the next scheduled report to check delivery.

## Coordinator and notification diagnostics

Connect as `FOCUSPLATFORM`. These queries inspect the coordinator without starting reconciliation or sending email:

```sql
SET LONG 100000
SELECT FINOPS_CORE_REPORT(NULL) AS REPORT FROM DUAL;

SELECT RUN_ID, STATUS, STARTED_AT, FINISHED_AT,
       PROVIDERS_FOUND, PIPELINES_FOUND, EMAIL_STATUS, EMAIL_ERROR
FROM FINOPS_CORE_RUN
ORDER BY RUN_ID DESC
FETCH FIRST 5 ROWS ONLY;

SELECT JOB_NAME, ENABLED, REPEAT_INTERVAL
FROM USER_SCHEDULER_JOBS
WHERE JOB_NAME = 'FINOPS_CORE_DAILY';
```

`FINOPS_CORE_REPORT(NULL)` uses the latest audit and asks enabled providers for their status. `EMAIL_STATUS='SENT'` records successful publication; confirm receipt in the subscribed mailbox.

## OCI failed files and automatic PK remediation

For a single detailed read-only report, connect as the ingestion schema owner (`FOCUSPLATFORM`) and run from `sql/install`:

```sql
@../monitoring/10_oci_remediation_diagnostic.sql
```

The standalone report covers Scheduler and coordinator runs, pipeline file states, remediation attempts and file totals, remaining stage rows, manual review, underlying errors, generation identity, and landing/MV row counts. It requires no parameters or external scripts and works with either native source format. It saves `finops_remediation_diagnostic_<UTC timestamp>.log` in the current client directory. Exact counts and tracking-table scans can take time on large datasets. It does not start recovery, jobs or pipelines or change database data; inspect any reported SQL errors before treating the output as complete.

`OCI_FOCUS_REMED_TIMESTAMP` accepts ten timestamp format families independently
of the current pipeline masks: date only (`YYYY-MM-DD`); UTC timestamps ending
in `Z` with minutes, seconds, or fractional seconds; and timestamps with an
explicit signed `HH:MM` offset, with minutes, seconds, or fractional seconds,
using either `T` or a single space between the date and time. Offsets are
normalized to UTC; date-only values become midnight. Existing formats remain
supported when the pipeline configuration changes. Time-bearing values without
a zone and ambiguous locale-specific dates are not inferred. These conversions
do not change the file-qualified primary-key remediation logic. Read-only SQL
regression checks are in `tests/finops/test_remediation_timestamp.sql` and
`tests/finops/test_remediation_classify.sql` at the repository root.

`OCI_FOCUS_REMED_NUMBER` converts dot-decimal numeric text, including signed
values and scientific notation, independently of session numeric separators.
Only empty source values become NULL; malformed numeric text raises a data
error. `tests/finops/test_remediation_number.sql` checks conversion and locale
independence. Source-name validation permits double dots inside identifiers
such as tenancy OCIDs while rejecting a complete `..` path segment; read-only
regression checks are in `tests/finops/test_remediation_source_names.sql`.

The existing combined report includes `EXCLUDED`, `DIAGNOSE`, `DEFERRED` and `PIPELINE_LOADED` counts and a bounded list of outstanding files with their last check and cause. `PIPELINE_LOADED` means Oracle completed the file; it is distinct from remediation `FULL`. Every failed file remains tracked, including access and unknown failures. Later coordinator runs recheck outstanding cases; do not reset a pipeline or edit Oracle-owned status tables to retry them.

```sql
SELECT PIPELINE_NAME, GENERATION_NO, SOURCE_NAME, FILE_STATE,
       ERROR_CODE, ERROR_MESSAGE
FROM OCI_FOCUS_FAIL_FILE
WHERE FILE_STATE IN ('EXCLUDED','DIAGNOSE','DEFERRED','ERROR')
ORDER BY FIRST_SEEN_AT;

SELECT PIPELINE_NAME, GENERATION_NO, RAWTOHEX(SOURCE_NAME_HASH) FILE_HASH,
       ORIGINAL_CHARGEPERIODSTART, ORIGINAL_REFERENCE, FINAL_REFERENCE,
       OUTCOME, CREATED_AT
FROM OCI_FOCUS_REMED_ROW
WHERE OUTCOME = 'REKEYED'
ORDER BY CREATED_AT DESC;

SELECT P.PIPELINE_NAME, P.STATUS_TABLE, O.LOGFILE_TABLE, O.BADFILE_TABLE
FROM USER_CLOUD_PIPELINES P
LEFT JOIN USER_LOAD_OPERATIONS O ON O.ID = P.OPERATION_ID;
```

Use the returned Oracle table names for read-only inspection of the exact file's status and diagnostic evidence. Generic reject-limit wrappers are insufficient to admit data remediation. Automatic classification uses only structured, attributable error fields; other diagnostic layouts remain `DIAGNOSE` for investigation. Access/permission/connectivity failures are excluded from data loading, not removed from tracking. COPY errors requeue only with empty stage, zero outcomes, absent sessions and terminal matching operations; otherwise their defer reason remains visible. `OCI_FOCUS_COPY_RECOVERY` retains requeue evidence.

A conflict on the exact landing PK is automatically retried with `original_reference || '~' || RAWTOHEX(SOURCE_NAME_HASH)`. The original 49-field row remains in `OCI_FOCUS_REMED_ROW.RAW_ROW_JSON`; the landing and MV shapes are unchanged. References exceeding 512 characters/bytes, an occupied qualified key without matching provenance, or other deterministic row failures remain in `OCI_FOCUS_REMED_MANUAL`. Use the existing manual resolution procedure after inserting/verifying the intended landing row. Never create another suffix or truncate evidence. Unknown or operational row failures retain stage rather than becoming manual data corrections.

The [ingestion design](../../design/02-oci-ingestion.md#oci_focus_remed_row_api) specifies provenance, atomic commits, allowed causes and recovery. Do not purge the row ledger with landing retention. Normal operation assumes immutable uniquely named objects and full rollback of a failed pipeline file; the rollback premise and race/recovery behavior require acceptance testing on the target ADB. The mutex serializes product workers, not Oracle pipeline retries, and elapsed retry intervals do not establish exhaustion. These changes target new installations; there is no migration procedure.

## Manual row resolution

Connect as `FOCUSPLATFORM` in a dedicated SQL*Plus or SQLcl session. Run these commands from `deployment/database-installation/sql/install`.

1. List pending manual rows and review their rejection reasons and original data. The report writes `manual_remediation_<UTC timestamp>.log` in the current client directory.

   ```sql
   @../monitoring/01_manual_remediation_report.sql
   ```

   The report prints a proposed `INSERT` for each eligible row. It maps fields from `RAW_ROW_JSON` to the actual landing columns and preserves source nulls. Missing fields or unsupported mappings appear under `review required`. For a custom 54-column landing, all 54 fields must be present in the original row and their types must be supported. The report keeps the original value on the `EDITABLE REFERENCE` line so the operator can choose the final reference.

2. Compare the original charge with the matching landing rows and check which references are already in use. For example:

   ```sql
   VARIABLE base_reference VARCHAR2(512)
   EXEC :base_reference := 'DEMO-101'
   @../monitoring/02_find_reference_variants.sql
   ```

   This writes `reference_variants_<UTC timestamp>.log` in the current client directory. It shows the exact reference and case-sensitive prefix matches in landing, followed by references recorded in remediation history.

3. Record the outcome after reviewing the charge:

   - **Distinct charge.** Set an approved new reference. For the standard 53-column landing, the maintenance example inserts the complete original row and records `INSERTED` in the same transaction:

     ```sql
     VARIABLE manual_id NUMBER
     VARIABLE new_reference VARCHAR2(512)
     EXEC :manual_id := 101
     EXEC :new_reference := 'DEMO-101-MANUAL'
     @02_providers/OCI/00_ingestion/maintenance/03_insert_complete_row_example_53.sql
     ```

     For another supported landing shape, review the generated statement, set `DEFINE OFF`, and edit the `EDITABLE REFERENCE` line. Execute only the reviewed `INSERT` and call `OCI_FOCUS_RESOLVE_MANUAL_ROW` with `INSERTED`, the final landing key, and a resolution note in the same session and transaction. The procedure commits the resolution and the insert together.
   - **Confirmed duplicate.** Call `OCI_FOCUS_RESOLVE_MANUAL_ROW` with `ACCEPTED_EXISTING`, the key of the matching landing row, and a note explaining how the duplicate was confirmed. Retain unresolved rows in `PENDING` until the source data supports a decision.

The [procedure contract](../../design/02-oci-ingestion.md#oci_focus_resolve_manual_row) describes the resolution states and landing key validation.

## Annual OCI FOCUS pipeline

`OCI_FOCUS_PIPELINE_YEARLY` runs on January 1 at 06:00 in `FINOPS_CORE_SCHEDULE_CONFIG.TIME_ZONE` and invokes [`OCI_FOCUS_CREATE_CURRENT_YEAR`](../../design/02-oci-ingestion.md#oci_focus_create_current_year). The procedure uses that same time zone to determine the year. If its pipeline is missing, it uses the previous year's source and load settings, updates the year in the Object Storage path, and starts the new pipeline. It requires an enabled OCI provider and a completed initial OAC load. If the current year's pipeline already exists, execution reports its status and leaves it as configured.

The pipeline startup step installs the job for new deployments. For an existing deployment, connect as `FOCUSPLATFORM` from `sql/install` and run the job installer:

```sql
@02_providers/OCI/00_ingestion/internal/08_install_annual_pipeline_job.sql
```

Rerun the same installer after changing the configured time zone to update an existing annual job's start date. The installer preserves its repeat interval and enabled state.

Check the next run and the last Scheduler outcome:

```sql
SELECT enabled, next_run_date, last_start_date, failure_count
FROM user_scheduler_jobs WHERE job_name = 'OCI_FOCUS_PIPELINE_YEARLY';

SELECT log_date, status, error#, additional_info
FROM user_scheduler_job_run_details WHERE job_name = 'OCI_FOCUS_PIPELINE_YEARLY'
ORDER BY log_date DESC FETCH FIRST 5 ROWS ONLY;
```

If ADB missed the scheduled run, or you installed the job after January 1 and the current-year pipeline is missing, run `EXEC OCI_FOCUS_CREATE_CURRENT_YEAR` as `FOCUSPLATFORM`. If a failed start has already left the new pipeline in `STOPPED`, inspect its settings and the Scheduler error before starting it with `DBMS_CLOUD_PIPELINE.START_PIPELINE`.

## ADB stop and restart windows

Scheduler runs inside ADB and cannot start a stopped database. Arrange the external start mechanism before the required module jobs and allow for database readiness. Module designs record job defaults; the core-selected IANA time zone controls local scheduling. Account for daylight-saving changes if the external start mechanism uses UTC.

After restart, inspect module audits and Scheduler history rather than assuming missed occurrences ran. The [job inventory](sql/monitoring/04_focusplatform_job_inventory.sql) shows time zones, next runs, enabled state and active jobs. The optional [rescheduler](sql/monitoring/03_reschedule_focusplatform_after_adb_start.sql) uses the configured time zone and preserves the OAC cadence. Durable module ledgers protect committed work, but source coverage and MV freshness still need separate verification.

## Optional defined-tag catch-up capacity

The [tag-value design](../../design/02-oci-tag-values.md#how-it-works) defines bounded batches, row limits and pending-key discovery. A scheduled call processes the oldest pending charge keys across all dates without day grouping, within its configured row cap and a five-minute soft deadline between atomic batches of at most 500 rows. Each invocation writes one audit with null window bounds. A date already visited is not closed to late arrivals: the per-charge ledger determines what remains pending. The optional [catch-up adjustment](sql/monitoring/05_accelerate_oci_tag_value_catchup.sql) sets a 40,000-row upper bound and a five-minute cadence for an installed, enabled, idle worker; the elapsed-time guard still applies. Measure duration, capacity, errors and ingestion impact first; overlapping triggers may be skipped. Record the original settings and reassess them after catch-up using the configuration, run audit and Scheduler history.

## Rebuild and publish the OAC cost-detail MV

For ordinary profile changes, follow [change a profile and publish an MV candidate with Python](python-installation.md#change-a-tag-profile). To choose another local landing table with a supported native 49- or 53-column layout, run [`rebuild_oci_focus_cost_detail_from_landing.sql`](sql/install/03_visualization/OAC/maintenance/rebuild_oci_focus_cost_detail_from_landing.sql) from `deployment/database-installation/sql/install`, with initialized [session inputs](#sql-maintenance-session-inputs) and optional `source_table` in `fp_install_config` (default `OCI_FOCUS_REPORTS`). It does not prompt for a table name.

The helper builds and validates a separate candidate and records it as `READY` without moving the published synonym. Inspect the build audit and candidate, then use the [explicit Python publication operation](python-installation.md#change-a-tag-profile) with that run ID. Check the source columns, FAST-refresh eligibility and OAC dataset compatibility against the [source-table requirements](../../design/03-oac-oci-focus-cost-detail.md#scope-and-dependencies). A successful Scheduler invocation alone does not prove a valid candidate, publication or fresh reporting data.

## OAC build capacity and failures

Size landing, MV, MV log, indexes and temporary workspace for retained volume. Initial setup builds an empty MV before ingestion; later candidates scan populated data. Record build duration, capacity and concurrent jobs.

A later candidate build and tag-value extraction use independent locks. If overlap causes pressure, record the worker's limit/cadence, prevent new starts, let any active invocation finish and restore the saved settings after validation. This is a capacity adjustment, not an extra first-installation step or a guarantee against snapshot errors.

For `ORA-01555`, retain the build audit and correlate its interval with `V$UNDOSTAT.TUNED_UNDORETENTION`, `MAXQUERYLEN` and `SSOLDERRCNT`. Inspect concurrent writes and available capacity before retrying. A configured undo-retention value or successful Scheduler invocation does not prove a completed build. Keep the existing synonym on its validated MV while a replacement is incomplete.

## Upgrade an existing tag-name MV to stable slots

From `deployment/database-installation/sql/install`, run `@03_visualization/OAC/maintenance/upgrade_oci_focus_cost_detail_to_tag_slots.sql` as `FOCUSPLATFORM` once. It updates the run-state constraint for safe `READY` cutover, installs the published-slot label view and new builder, and requests a full replacement MV in the background. It does not drop or refresh the current published MV. Wait for a `COMPLETE` build whose MV matches the synonym, then run the OAC verifier and inspect `OAC_OCI_FOCUS_TAG_SLOT_V`. This first upgrade changes old tag-name columns to `TAG_n`; OAC workbooks using those old names need a one-time rebind. Later profile additions retain existing `TAG_n` bindings. Build duration depends on landing volume, storage, and available database resources; measure it in the target deployment.

Check the build and Scheduler result with the existing OAC verifier and this query:

```sql
SELECT r.run_id, r.status, r.source_table, r.mv_name, r.mv_rows,
       r.error_code, r.error_message, r.started_at, r.finished_at
FROM oac_oci_focus_cost_detail_run r
WHERE r.run_kind='BUILD'
ORDER BY r.run_id DESC
FETCH FIRST 5 ROWS ONLY;

SELECT s.table_name AS published_mv, m.staleness, m.compile_state,
       m.refresh_method
FROM user_synonyms s JOIN user_mviews m ON m.mview_name=s.table_name
WHERE s.synonym_name='OAC_OCI_FOCUS_COST_DETAIL';
```

The `COMPLETE` build must match the synonym target. A finished Scheduler job alone is insufficient. Both supported native layouts preserve the same 53 fixed output names and types; the selected profile determines the additional tag slots. Arbitrary scalar layouts are rejected. Review profile changes in OAC before publishing a different tag contract. FAST eligibility is an Oracle capability test, so a table with unsupported columns or transformations is rejected without publishing it. The original `OAC_OCI_FOCUS_COST_DETAIL_API.BUILD_ACTIVE` still builds from `OCI_FOCUS_REPORTS`; use this rebuild helper when the source table or its structure must be chosen explicitly.

## Configure and run rolling retention

Fresh ingestion installs the rolling-retention component but leaves its monthly job disabled and runs no cleanup. Review the [retention design](../../design/02-oci-ingestion.md#optional-rolling-retention-execution) for cutoff protection, pipeline blockers, transaction boundaries and MV behavior before opting in.

For an existing ingestion deployment without any retention objects, a qualified operator can install the create-only component as `FOCUSPLATFORM`, from `deployment/database-installation/sql/install`:

```sql
@02_providers/OCI/00_ingestion/internal/09_install_retention.sql
```

Prerequisites are the OCI landing and pipeline metadata, common core schedule API, and direct `DBMS_LOCK` access supplied by schema installation. The OAC synonym, MV and capability-analysis table are required before an actual nonempty cleanup; their checks are deferred until execution because ingestion is installed before the OAC database module. Do not rerun the full ingestion installer on a populated schema. This component refuses existing retention objects and does not upgrade/reset a partial or populated retention installation. For new deployments, the provider's combined report includes the latest retention outcome; existing deployments can inspect the audit queries below without recompiling the provider report.

### Choose or change the policy

Connect as `FOCUSPLATFORM`. Set the persistent policy, for example:

```sql
EXEC OCI_FOCUS_RETENTION_API.SET_POLICY(24);
SELECT KEEP_MONTHS FROM OCI_FOCUS_RETENTION_CONFIG WHERE CONFIG_ID=1;
```

Only whole numbers **at least 12** are accepted. The policy change does not delete rows, enable the job, or start a run. The next preview or scheduled invocation reads the new policy. A run already in progress uses the policy captured when it started.

The [retention design](../../design/02-oci-ingestion.md#optional-rolling-retention-execution) defines UTC cutoffs and protected periods; review the preview before enabling cleanup.

### Preview, then opt in

Preview is the default and never deletes landing rows. It records metadata counts in the audit tables; it is not a read-only session in the sense of making no audit writes.

```sql
EXEC OCI_FOCUS_RETENTION_API.RUN;
```

This shows totals and monthly counts, never source rows. It checks affected-year pipelines too, and reports `BLOCKED` if one is active. A preview does not establish MV DELETE-refresh capability; that is verified again before an actual nonempty delete.

Enable the monthly job only after reviewing the policy and testing on disposable data:

```sql
EXEC DBMS_SCHEDULER.ENABLE('OCI_FOCUS_RETENTION_MONTHLY');

SELECT JOB_NAME,ENABLED,REPEAT_INTERVAL,NEXT_RUN_DATE
FROM USER_SCHEDULER_JOBS
WHERE JOB_NAME='OCI_FOCUS_RETENTION_MONTHLY';
```

The ingestion startup verifier expects the installation default (retention job disabled, year pipelines stopped). After opting into retention, use the configuration/job queries and run audits in this guide rather than treating that startup verifier as an operational health check.

Default schedule: **day 1 of each month at 03:30 in the installation-selected time zone**, using the core schedule API. Inspect `NEXT_RUN_DATE` after enabling. The time zone controls execution time; UTC charge dates control retention. Enabling does not change the policy. To change only the monthly time, for example to 05:15:

```sql
BEGIN
  DBMS_SCHEDULER.SET_ATTRIBUTE(
    'OCI_FOCUS_RETENTION_MONTHLY','repeat_interval',
    'FREQ=MONTHLY;BYMONTHDAY=1;BYHOUR=05;BYMINUTE=15;BYSECOND=00');
END;
/
```

To stop future triggers:

```sql
EXEC DBMS_SCHEDULER.DISABLE('OCI_FOCUS_RETENTION_MONTHLY');
```

Disabling a schedule is not an undo operation and does not forcibly interrupt a running cleanup. Inspect running jobs separately.

### Execute manually without enabling a schedule

The same procedure can perform the rolling cleanup on demand. This command is **destructive** and does not ask an interactive confirmation:

```sql
EXEC OCI_FOCUS_RETENTION_API.RUN(P_PREVIEW_ONLY=>0);
```

It uses the configured policy. A per-call override is also supported without changing the stored policy, and still requires at least 12 months:

```sql
-- Preview a 36-month policy for this call only.
EXEC OCI_FOCUS_RETENTION_API.RUN(P_KEEP_MONTHS=>36,P_PREVIEW_ONLY=>1);
```

The existing [manual range helper](#purge-expired-oci-focus-landing-rows) remains separate: it accepts inclusive first/last months and requires confirmation. It retains its stricter stop-all-year-pipelines prerequisite. It does not inherit the rolling API's minimum-retention protection. Never run that helper concurrently with rolling retention.

### Blockers, recovery and refresh checks

Keep affected historical pipelines and all manual/recovery writers idle; retention never stops them automatically. `BLOCKED` requires inspecting the named pipeline or competing invocation and arranging its state before retrying. `FAILED` can include committed months: inspect the month audit before another run. Disabling the job prevents future triggers and does not undo committed deletes or forcibly stop an active run. Never overlap rolling retention with the separate range helper.

The API does not refresh the MV. After deletion, inspect the normal refresh audit and reporting data separately. Validate pipeline blocking, monthly partial recovery and DELETE propagation with disposable data before production use. Scheduler status alone does not prove current reporting data.

### Inspect results

```sql
SELECT RUN_ID,STARTED_AT,FINISHED_AT,KEEP_MONTHS,CUTOFF_UTC,
       PREVIEW_ONLY,STATUS,ROWS_ELIGIBLE,ROWS_DELETED,MESSAGE
FROM OCI_FOCUS_RETENTION_RUN
ORDER BY RUN_ID DESC FETCH FIRST 10 ROWS ONLY;

SELECT MONTH_START_UTC,ROWS_ELIGIBLE,ROWS_DELETED,COMMITTED_AT
FROM OCI_FOCUS_RETENTION_MONTH
WHERE RUN_ID = &run_id
ORDER BY MONTH_START_UTC;

SELECT JOB_NAME,STATUS,ACTUAL_START_DATE,ERROR#,ADDITIONAL_INFO
FROM USER_SCHEDULER_JOB_RUN_DETAILS
WHERE JOB_NAME='OCI_FOCUS_RETENTION_MONTHLY'
ORDER BY LOG_DATE DESC FETCH FIRST 10 ROWS ONLY;
```

`PREVIEW` means counts only; `NO_DATA` means a destructive invocation had no eligible rows; `COMPLETED` means the landing deletes committed, not that the MV refreshed. `BLOCKED` and `FAILED` require reading the message and monthly progress. Eligible counts are observations at the start and can differ from deletion counts if other writers intervene. Audit history is retained; this component does not purge its own logs automatically.

## Shared remediation stage storage

Normal remediation and interrupted-file recovery reclaim `OCI_FOCUS_REMED_STAGE`
with `TRUNCATE TABLE ... DROP STORAGE` after each fully accounted file. File
outcomes are committed first; an explicit empty-stage check precedes the DDL,
and the existing session mutex stays held across its implicit commits. Both
`FULL` and `PARTIAL` outcomes can reclaim an empty stage because manual rows
have already been preserved separately. Interrupted or unprocessed stage rows
are retained for recovery. This changes storage cleanup, not the stage schema,
date/number conversion, duplicate-key policy, landing rows, or provenance.

Direct-path `COPY_DATA` followed only by row deletes can leave a growing high
water mark. Repeated full stage scans then read previously used blocks despite
few current rows. Do not apply this truncate policy to landing, audit, or
progress tables, whose retained rows have different lifecycles.

## Purge expired OCI FOCUS landing rows

For an opt-in rolling policy, use the [rolling retention procedure](#configure-and-run-rolling-retention). The independent range helper below is an operator action with stricter pipeline prerequisites; it is not an initial installation step.

To delete a retention interval of complete months, first stop all OCI FOCUS year pipelines and wait until no pipeline Scheduler run remains active. Keep manual loads, recovery workers and other landing writers stopped throughout the preview and deletion; the checks are not a database-wide writer lock. Connect as `FOCUSPLATFORM` in a dedicated SQL*Plus session with no unrelated pending transaction, start from `deployment/database-installation/sql/install`, and run:

```sql
@02_providers/OCI/00_ingestion/maintenance/purge_oci_focus_reports_before.sql
```

Enter **first month** and **last month** as `YYYY-MM`, both inclusive. Days are not accepted. For example, `2024-01` through `2024-03` means UTC `ChargePeriodStart >= 2024-01-01 00:00:00` and `< 2024-04-01 00:00:00`. Single-month and cross-year ranges are supported. Invalid dates and reversed ranges stop before any landing deletion. The historical filename is retained for compatibility; it no longer means "everything before a day-level cutoff".

The script verifies FAST capability after single-table DML for the published MV, previews the interval and total/per-month row counts, and only then asks for `PURGE`. Enter anything else to cancel. The prerequisite analysis uses `MV_CAPABILITIES_TABLE`; no landing rows are deleted before confirmation. A capability failure stops the operation. An interval containing no rows has no landing data to delete.

The cleanup uses `DELETE`, not `TRUNCATE`, partition removal or a backup table. It commits each month and prints its deleted-row count. Before a month's commit its changes can roll back; **already committed months cannot be undone by `ROLLBACK`**. On failure, the current uncommitted month rolls back, while earlier committed months remain deleted. Review the printed progress and actual landing data before deciding whether to rerun the same interval; already deleted rows will not be deleted twice. No row copies are created by this script.

Selection is based on the stored UTC **charge period**, not the source file's folder/date. A charge from the last day of March may be deleted even if it arrived in an April file. Reloading only the March folder may therefore be incomplete and can also include rows outside March. Reloading, temporary pipelines, file tracking and duplicate handling are separate operations and are not implemented or triggered by this cleanup. Do not reset an annual pipeline as part of the delete.

For a two-year policy, the operator chooses the last expired month and the earliest month to remove, reviews the preview, and executes the helper manually. There is no automatic rolling window, scheduling or future-ingestion filter: later loads may introduce old rows again. Decide separately whether the policy retains the current partial month plus complete historical months. Monthly commits limit transaction scope; they do not guarantee a small undo requirement for a very large month.

The MV and its log are maintained by Oracle. The published MV retains the old rows until the next successful FAST refresh; this script does not start a refresh. Check the landing and the refresh run audit before returning the reporting data to use and resuming pipelines. Fewer rows can reduce storage/data-processing needs, but `DELETE` does not automatically return all allocated segment space and query speed still depends on access paths and partition pruning. Validate this destructive operation and its subsequent MV refresh with disposable data before production retention cleanup; no destructive live test is claimed here.
