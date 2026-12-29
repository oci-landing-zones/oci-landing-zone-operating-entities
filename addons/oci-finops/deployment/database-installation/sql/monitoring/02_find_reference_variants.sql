-- SQL*Plus or SQLcl. Use a dedicated session as the ingestion schema owner.
-- Usage: @02_find_reference_variants.sql "<base_reference>"
SET ECHO OFF
SET VERIFY OFF
SET FEEDBACK ON
SET DEFINE ON
SET LINESIZE 260
SET PAGESIZE 50000
SET TRIMSPOOL ON
WHENEVER OSERROR EXIT FAILURE
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

VARIABLE base_reference VARCHAR2(512)

DECLARE
  l_input VARCHAR2(32767) := TRIM(q'!&1!');
BEGIN
  IF l_input IS NULL OR LENGTHB(l_input) > 512
     OR REGEXP_LIKE(l_input, '[[:cntrl:]]') THEN
    RAISE_APPLICATION_ERROR(-20911, 'Pass a base reference of up to 512 bytes as the first argument');
  END IF;
  :base_reference := l_input;
END;
/
UNDEFINE 1

COLUMN log_stamp NEW_VALUE log_stamp NOPRINT
SELECT TO_CHAR(SYS_EXTRACT_UTC(SYSTIMESTAMP), 'YYYYMMDD_HH24MISSFF3') AS log_stamp FROM dual;
SPOOL reference_variants_&log_stamp..log
SET DEFINE OFF

PROMPT === 1. Base reference and variants present in landing ===
COLUMN landing_table FORMAT A30
COLUMN chargeperiodstart FORMAT A30
COLUMN reference_number FORMAT A128 WORD_WRAPPED
COLUMN match_type FORMAT A12
VARIABLE reference_matches REFCURSOR

DECLARE
  l_sources CLOB;
  l_reference VARCHAR2(261);
BEGIN
  FOR c IN (
    SELECT table_name,
           MAX(CASE WHEN column_name IN ('X_REFERENCENUMBER', 'OCI_REFERENCENUMBER') THEN column_name END) column_name
    FROM user_tab_cols
    WHERE REGEXP_LIKE(table_name, '^OCI_FOCUS_REPORTS[A-Z0-9_$#]*$')
      AND user_generated = 'YES' AND virtual_column = 'NO'
      AND table_name IN (SELECT table_name FROM user_tables)
    GROUP BY table_name
    HAVING COUNT(CASE WHEN column_name = 'CHARGEPERIODSTART' THEN 1 END) = 1
       AND COUNT(CASE WHEN column_name IN ('X_REFERENCENUMBER', 'OCI_REFERENCENUMBER') THEN 1 END) = 1
       AND (
         (COUNT(*) = 49 AND COUNT(CASE WHEN column_name = 'OCI_REFERENCENUMBER' THEN 1 END) = 1)
         OR (COUNT(*) = 53 AND COUNT(CASE WHEN column_name = 'X_REFERENCENUMBER' THEN 1 END) = 1)
       )
    ORDER BY table_name
  ) LOOP
    l_reference := DBMS_ASSERT.ENQUOTE_NAME(c.column_name, FALSE);
    IF l_sources IS NOT NULL THEN l_sources := l_sources || ' UNION ALL '; END IF;
    l_sources := l_sources ||
      'SELECT ' || DBMS_ASSERT.ENQUOTE_LITERAL(c.table_name) || ' AS landing_table, ' ||
      'TO_CHAR(chargeperiodstart, ''YYYY-MM-DD HH24:MI:SS.FF6'') AS chargeperiodstart, ' ||
      l_reference || ' AS reference_number FROM ' || DBMS_ASSERT.ENQUOTE_NAME(c.table_name, FALSE);
  END LOOP;

  IF l_sources IS NULL THEN
    RAISE_APPLICATION_ERROR(-20912, 'No native 49- or 53-column FOCUS landing table was found');
  END IF;

  OPEN :reference_matches FOR
    'WITH reference_input AS (SELECT :base AS base_reference FROM dual), ' ||
    'landing_rows AS (' || l_sources || ') ' ||
    'SELECT l.landing_table, l.chargeperiodstart, l.reference_number, ' ||
    'CASE WHEN l.reference_number = p.base_reference THEN ''EXACT'' ELSE ''WITH SUFFIX'' END AS match_type ' ||
    'FROM landing_rows l CROSS JOIN reference_input p ' ||
    'WHERE SUBSTR(l.reference_number, 1, LENGTH(p.base_reference)) = p.base_reference ' ||
    'ORDER BY l.reference_number, l.chargeperiodstart, l.landing_table'
    USING :base_reference;
END;
/
PRINT reference_matches

PROMPT === 2. Original and final references recorded by automatic remediation ===
COLUMN pipeline_name FORMAT A32
COLUMN original_reference FORMAT A85 WORD_WRAPPED
COLUMN final_reference FORMAT A85 WORD_WRAPPED
SELECT DISTINCT pipeline_name, original_reference, final_reference
FROM oci_focus_remed_row
WHERE SUBSTR(original_reference, 1, LENGTH(:base_reference)) = :base_reference
   OR SUBSTR(final_reference, 1, LENGTH(:base_reference)) = :base_reference
ORDER BY pipeline_name, original_reference, final_reference;

PROMPT === 3. References recorded by manual resolution ===
COLUMN resolved_reference FORMAT A110 WORD_WRAPPED
SELECT manual_id, pipeline_name, resolution_status,
       resolved_oci_referencenumber AS resolved_reference
FROM oci_focus_remed_manual
WHERE SUBSTR(resolved_oci_referencenumber, 1, LENGTH(:base_reference)) = :base_reference
ORDER BY pipeline_name, manual_id;

SPOOL OFF
SET DEFINE ON
