# Import the FOCUSPLATFORM OAC workbook

Import the supplied workbook, configure its destination database connection and check the results.

## Contents

- [Package contents and prerequisites](#package-contents-and-prerequisites)
- [Import steps](#import-steps)
- [Acceptance checks](#acceptance-checks)
- [Check the database reader if connection access fails](#check-the-database-reader-if-connection-access-fails)
- [After reporting profile changes](#after-reporting-profile-changes)
- [Updating the package](#updating-the-package)

## Package contents and prerequisites

Download [FOCUSPLATFORM_OAC_FINOPS_DASHBOARDS.dva](https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/content/addons/oci-finops/content/FOCUSPLATFORM_OAC_FINOPS_DASHBOARDS.dva). It includes one workbook, `FOCUSPLATFORM_FINOPS_DASHBOARD_2.0`, seven canvases and twelve datasets. It contains no exported dataset rows or connection credentials and requires no import password. Its connection definition, `conn_focus_prd_adb`, must be configured for the destination.

Before importing, confirm:

- OAC is at the source update level or later; avoid importing from a newer update into an older one.
- [OAC-to-ADB connectivity](oac-service-setup.md) is ready, and you can import content and configure connections.
- The database installation includes the landing, active tag profile and published OAC cost-detail source, plus the modules used by the Advisor, Budgets, Forecast and Anomalies canvases.
- The reporting account can query the published cost-detail source and the destination modules' reporting views and snapshot tables. Module 00 supplies the schema read grant; see the [access contract](../../design/00-schema-bootstrap.md#created-objects-and-access).

The cost-detail dataset queries `FOCUSPLATFORM.OAC_OCI_FOCUS_COST_DETAIL`, not a physical versioned MV name. Its packaged metadata contains the [common 53 scalar fields](../../design/03-oac-oci-focus-cost-detail.md#published-cost-interface) and six tag slots: 59 columns in total, without the raw tags JSON. Both native 49-column and 53-column installations publish this same interface. Refresh dataset metadata after rebinding; do not bind this dataset directly to the native landing table.

The workbook uses six generic columns, `TAG_1` to `TAG_6`. Resolve their meanings through `OAC_OCI_FOCUS_TAG_SLOT_V`. Fewer slots require removing affected charts/formulas; more slots require additional visuals to expose them.

The supplied tag aliases are Cost Center, Application, Environment, Owner, Business Unit and Project, respectively. Check the destination slot mapping before interpreting the charts; update the parameter aliases and tag calculations if that mapping differs.

The **Commitment** chart is an illustration, not commercial contract reporting. Its dedicated example dataset assumes a 500,000 commitment per currency for calendar year 2026 and uses actual billed costs as illustrative consumption. Do not treat those balances as actual contractual amounts. The separate commercial dataset requires the account/contract module and successful synchronization; its presence in the package does not prove that commercial information is available in the destination.

## Import steps

1. Sign in to OAC. For team use, select the approved **Shared Folders** destination in Catalog before importing. Importing from Home places content in **My Folders**.
2. Choose **Import Workbook/Flow**, select the downloaded DVA and import. No package password is expected. Avoid replacing an existing workbook unintentionally.
3. Wait for **Import Successful** and open the workbook.
4. In **Navigator → Data → Connections**, open `conn_focus_prd_adb` → **Actions → Inspect**. Set the destination ADB endpoint, required wallet/connection settings and `OAC_FOCUS_READER` credentials. Test and save. Do not use the source environment's credentials.
5. Refresh dataset metadata and workbook data. If a dataset reports a missing connection, bind it to the configured connection, retaining `FOCUSPLATFORM` and the existing column names.
6. Complete the acceptance checks below, then [share the workbook and its dependencies](oac-user-onboarding.md). Do not create a separate connection for every viewer.

Use the Data connection referenced by the imported datasets, rather than the separate semantic-model connection administration. See Oracle's [workbook import procedure](https://docs.oracle.com/en/cloud/paas/analytics-cloud/acubi/import-workbook-file.html).

## Acceptance checks

- The workbook opens on **Overview**. All seven canvases open: **Overview**, **Monthly Comparison**, **Tag Analysis**, **Budgets**, **Advisor**, **Forecast** and **Anomalies**.
- Cost-detail metadata has 59 fields with the supplied six-slot profile, including `CHARGECLASS`, `COMMITMENTDISCOUNTSTATUS`, `CONTRACTEDCOST`, `CONTRACTEDUNITPRICE` and `REGIONNAME`; `TAG_7` and the raw `TAGS` JSON are absent from this dataset.
- Cost totals agree with the destination database for the same period, currency and filters.
- Tag slots have the expected meanings and coverage; Advisor queries the destination's views.
- Forecast currency and the Advisor savings-chart currency initialize from their respective source columns. USD may legitimately appear when the source reports USD. Neither the workbook nor its numeric labels perform currency conversion.
- The **Commitment** illustration retains its documented example assumptions. A zero-event Anomalies result is valid when monitors are available but the source returned no events; it is different from a query or connection error.
- There are no missing-dataset/connection errors. Test the imported datasets against the destination rather than treating import success as proof of fresh data.
- An intended viewer can use the workbook in their own session after [consumer access setup](oac-user-onboarding.md).

## Check the database reader if connection access fails

Module 00 creates `OAC_FOCUS_READER` and its grants. Check the connection targets the correct ADB and uses that account. Test as the reader:

```sql
SELECT COUNT(*) FROM FOCUSPLATFORM.OAC_OCI_FOCUS_COST_DETAIL;
```

For database authorization failures, have the DBA compare the [access contract](../../design/00-schema-bootstrap.md#created-objects-and-access) and use the [reader grant verification/repair script](../database-installation/sql/install/00_schema/01_grant_oac_reader_access.sql) when appropriate. OAC metadata HTTP 403 errors instead require checking [dataset and connection sharing](oac-user-onboarding.md#troubleshooting).

## After reporting profile changes

[Apply the profile, build and explicitly publish its candidate with Python](../database-installation/python-installation.md#change-a-tag-profile), then refresh OAC dataset metadata and review presentation:

| Change | Required review |
| --- | --- |
| Add tags to the current profile | Existing slots remain stable; add visuals for new slots if required. |
| Select another profile | Slot meanings/counts can change; review filters, labels, calculations and missing columns. |
| Same tag name in different namespaces | Distinct slots remain separate; use `OAC_OCI_FOCUS_TAG_SLOT_V` for the namespace and label. |

## Updating the package

Re-export the workbook as DVA with **Include Data** and **Include Connection Credentials** off. Keep dataset metadata and the connection definition; each destination supplies its endpoint and credentials. See Oracle's [DVA export guidance](https://docs.oracle.com/en/cloud/paas/analytics-cloud/acubi/faqs-export-items-dva-format.html).
