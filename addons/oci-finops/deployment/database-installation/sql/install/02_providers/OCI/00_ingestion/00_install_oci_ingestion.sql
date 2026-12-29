-- Install the complete OCI FOCUS ingestion provider as FOCUSPLATFORM.
-- Start SQL*Plus in deployment/database-installation/sql/install. This is the only operator command for this
-- module. It creates one landing, one shared remediation stage, year pipelines,
-- and the provider adapter for the already-enabled common daily coordinator.
SET ECHO OFF VERIFY OFF DEFINE OFF FEEDBACK ON SERVEROUTPUT ON SIZE UNLIMITED
SET LINESIZE 190 PAGESIZE 100
WHENEVER OSERROR EXIT FAILURE
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK
@00_schema/01_validate_install_parameters.sql
@00_schema/02_set_focus_source_format.sql
DECLARE
  S JSON_OBJECT_T:=JSON_OBJECT_T.PARSE(JSON_QUERY(:fp_install_config,'$.focus_source' RETURNING CLOB ERROR ON ERROR));
  M VARCHAR2(30);
BEGIN
  S.ON_ERROR(1); M:=S.GET_STRING('mode');
  IF M IS NULL OR M NOT IN ('ORACLE_MANAGED','CUSTOM_BUCKET') THEN
    RAISE_APPLICATION_ERROR(-20990,'focus_source.mode must be ORACLE_MANAGED or CUSTOM_BUCKET');
  END IF;
  IF M='CUSTOM_BUCKET' AND (S.GET_STRING('region') IS NULL OR S.GET_STRING('namespace') IS NULL OR S.GET_STRING('bucket') IS NULL) THEN
    RAISE_APPLICATION_ERROR(-20990,'Customer source requires region, namespace and bucket');
  END IF;
END;
/

PROMPT OCI FOCUS INGESTION INSTALLATION

DECLARE
  L_CORE NUMBER;
  L_OCI NUMBER;
  L_PIPELINES NUMBER;
  L_PROVIDERS NUMBER;
  L_RUNNING NUMBER;
  L_LOCK_POLICY NUMBER;
  L_JOB VARCHAR2(5);
  L_NOTIFY CHAR(1);
BEGIN
  IF SYS_CONTEXT('USERENV', 'SESSION_USER') <> 'FOCUSPLATFORM' THEN
    RAISE_APPLICATION_ERROR(-20960,
      'Connect as FOCUSPLATFORM before installing OCI ingestion');
  END IF;
  SELECT COUNT(*) INTO L_CORE FROM USER_OBJECTS
   WHERE OBJECT_NAME IN ('FINOPS_CORE_PROVIDER', 'FINOPS_CORE_RUN_DAILY',
                         'FINOPS_CORE_REPORT') AND STATUS = 'VALID';
  SELECT COUNT(*) INTO L_OCI FROM USER_OBJECTS
   WHERE OBJECT_NAME LIKE 'OCI_FOCUS_%';
  SELECT COUNT(*) INTO L_PIPELINES FROM USER_CLOUD_PIPELINES
   WHERE REGEXP_LIKE(PIPELINE_NAME, '^OCI_FOCUS_REPORTS_LOAD_[0-9]{4}$');
  SELECT COUNT(*) INTO L_PROVIDERS FROM FINOPS_CORE_PROVIDER
   WHERE PROVIDER_CODE = 'OCI';
  SELECT COUNT(*) INTO L_RUNNING FROM USER_SCHEDULER_RUNNING_JOBS
   WHERE JOB_NAME = 'FINOPS_CORE_DAILY';
  SELECT COUNT(*) INTO L_LOCK_POLICY FROM USER_SOURCE
   WHERE NAME = 'FINOPS_CORE_RUN_DAILY' AND TYPE = 'PROCEDURE'
     AND UPPER(TEXT) LIKE '%TIMEOUT => 0%';
  SELECT ENABLED INTO L_JOB FROM USER_SCHEDULER_JOBS
   WHERE JOB_NAME = 'FINOPS_CORE_DAILY';
  SELECT ENABLED INTO L_NOTIFY FROM FINOPS_CORE_NOTIFY_CONFIG
   WHERE CONFIG_ID = 1;
  IF L_CORE <> 3 OR L_OCI <> 0 OR L_PIPELINES <> 0 OR
     L_PROVIDERS <> 0 OR L_RUNNING <> 0 OR L_LOCK_POLICY <> 1 OR
     L_JOB <> 'TRUE' OR L_NOTIFY NOT IN ('Y', 'N') THEN
    RAISE_APPLICATION_ERROR(-20961,
      'OCI ingestion requires a clean provider state and updated, idle common core');
  END IF;
  DBMS_OUTPUT.PUT_LINE('Core and clean OCI provider preflight passed');
END;
/

-- The landing and remediation schema do not depend on the selected source
-- year. P_INIT ends before 2024; monthly partitions begin with 2024 data.
@02_providers/OCI/00_ingestion/internal/01_create_oci_storage.sql
@02_providers/OCI/00_ingestion/internal/02_install_failure_detection.sql
@02_providers/OCI/00_ingestion/internal/02a_install_remediation_api.sql
@02_providers/OCI/00_ingestion/internal/03_install_row_remediation.sql
@02_providers/OCI/00_ingestion/internal/04_install_recovery.sql
@02_providers/OCI/00_ingestion/internal/09_install_retention.sql
@02_providers/OCI/00_ingestion/internal/05_install_reporting_adapter.sql

-- Stop before creating live source pipelines if any procedure failed to
-- compile. DDL already committed, so inspect USER_ERRORS rather than rerunning.
DECLARE
  L_VALID_CODE NUMBER;
  L_INVALID NUMBER;
BEGIN
  SELECT COUNT(*) INTO L_VALID_CODE FROM USER_OBJECTS
   WHERE OBJECT_NAME IN ('OCI_FOCUS_SOURCE_PREFIX',
       'OCI_FOCUS_FILL_SOURCE_URIS', 'OCI_FOCUS_DISCOVER_FAILURES',
       'OCI_FOCUS_REMED_MUTEX', 'OCI_FOCUS_REMED_ROW_API', 'OCI_FOCUS_REMED_NUMBER',
       'OCI_FOCUS_REMED_TIMESTAMP', 'OCI_FOCUS_REMEDIATE_FILES',
       'OCI_FOCUS_RESOLVE_MANUAL_ROW',
       'OCI_FOCUS_COPY_RECOVERY_DECIDE', 'OCI_FOCUS_RECOVER_COPYING',
       'OCI_FOCUS_RECOVER_ACTIVE_FILE',
       'OCI_FOCUS_GET_INGESTION_REPORT', 'OCI_FOCUS_CORE_API', 'OCI_FOCUS_RETENTION_API')
     AND OBJECT_TYPE IN ('FUNCTION','PROCEDURE','PACKAGE','PACKAGE BODY')
     AND STATUS = 'VALID';
  SELECT COUNT(*) INTO L_INVALID FROM USER_OBJECTS
   WHERE OBJECT_NAME LIKE 'OCI_FOCUS_%' AND STATUS <> 'VALID';
  IF L_VALID_CODE <> 19 OR L_INVALID <> 0 THEN
    RAISE_APPLICATION_ERROR(-20965,
      'OCI provider code is incomplete or invalid; inspect USER_ERRORS');
  END IF;
  DBMS_OUTPUT.PUT_LINE('OCI code compilation gate passed');
END;
/

-- Recheck the source immediately before configuring the stopped pipelines.
SET ECHO OFF VERIFY OFF DEFINE OFF SERVEROUTPUT ON SIZE UNLIMITED FEEDBACK OFF
SET LINESIZE 180 PAGESIZE 100
@02_providers/OCI/00_ingestion/internal/00_discover_focus_source.sql
@02_providers/OCI/00_ingestion/internal/06_choose_source_year.sql
SET DEFINE OFF

@02_providers/OCI/00_ingestion/verify/00_verify_oci_ingestion.sql

PROMPT OCI INGESTION STRUCTURE COMPLETE; YEAR PIPELINES REMAIN STOPPED UNTIL OAC MV INITIALIZATION
