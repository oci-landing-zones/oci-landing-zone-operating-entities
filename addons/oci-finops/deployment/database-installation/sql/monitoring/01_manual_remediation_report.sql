-- SQL*Plus or SQLcl. Use a dedicated session as the ingestion schema owner.
-- Generates a read-only report and proposed INSERT statements for native 49- and 53-column FOCUS rows.
SET ECHO OFF
SET VERIFY OFF
SET FEEDBACK ON
SET SERVEROUTPUT ON SIZE UNLIMITED FORMAT WRAPPED
SET LINESIZE 32767
SET PAGESIZE 50000
SET LONG 2000000000
SET LONGCHUNKSIZE 32767
SET TRIMSPOOL ON
WHENEVER OSERROR EXIT FAILURE
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

COLUMN log_stamp NEW_VALUE log_stamp NOPRINT
SELECT TO_CHAR(SYS_EXTRACT_UTC(SYSTIMESTAMP), 'YYYYMMDD_HH24MISSFF3') AS log_stamp FROM dual;
SPOOL manual_remediation_&log_stamp..log
SET DEFINE OFF

PROMPT === 1. Pending rows, rejection reasons, and original data ===
COLUMN pipeline_name FORMAT A32
COLUMN source_name FORMAT A110 WORD_WRAPPED
COLUMN error_message FORMAT A130 WORD_WRAPPED
COLUMN raw_row_json FORMAT A160 WORD_WRAPPED
SELECT m.manual_id, m.pipeline_name, m.generation_no, q.source_name,
       f.state AS file_state, m.created_at, m.error_code, m.error_message, m.raw_row_json
FROM oci_focus_remed_manual m
LEFT JOIN oci_focus_fail_file q
  ON q.pipeline_name = m.pipeline_name AND q.generation_no = m.generation_no
 AND q.source_name_hash = m.source_name_hash
LEFT JOIN oci_focus_remed_file f
  ON f.pipeline_name = m.pipeline_name AND f.generation_no = m.generation_no
 AND f.source_name_hash = m.source_name_hash
WHERE m.resolution_status = 'PENDING'
ORDER BY m.manual_id;

PROMPT === 2. Proposed INSERT statements for review ===
PROMPT Run SET DEFINE OFF before pasting an INSERT into SQL*Plus or SQLcl.
PROMPT The EDITABLE REFERENCE line contains the original reference.

DECLARE
  FUNCTION literal(p_text VARCHAR2) RETURN VARCHAR2 IS
  BEGIN
    RETURN '''' || REPLACE(p_text, '''', '''''') || '''';
  END;

  PROCEDURE emit_insert(p_id NUMBER, p_table VARCHAR2, p_original CLOB) IS
    l_row JSON_OBJECT_T := JSON_OBJECT_T.PARSE(p_original);
    l_json CLOB;
    l_reference VARCHAR2(128);
    l_original_ref VARCHAR2(32767);
    l_item JSON_ELEMENT_T;
    l_chunk VARCHAR2(4000);
    l_pos PLS_INTEGER := 1;
    l_count PLS_INTEGER := 0;
    l_expected_count PLS_INTEGER;
    l_reference_count PLS_INTEGER;
    l_generated BOOLEAN := FALSE;
    l_identifier VARCHAR2(261);
    l_separator VARCHAR2(2);
    TYPE line_list IS TABLE OF VARCHAR2(32767) INDEX BY PLS_INTEGER;
    l_columns line_list;
    l_values line_list;
    l_paths line_list;
  BEGIN
    IF p_table IS NULL OR NOT REGEXP_LIKE(p_table, '^OCI_FOCUS_REPORTS[A-Z0-9_$#]*$') THEN
      RAISE_APPLICATION_ERROR(-20901, 'Pipeline has no recognized landing table');
    END IF;

    SELECT COUNT(*),
           COUNT(CASE WHEN column_name IN ('X_REFERENCENUMBER', 'OCI_REFERENCENUMBER') THEN 1 END),
           MAX(CASE WHEN column_name IN ('X_REFERENCENUMBER', 'OCI_REFERENCENUMBER') THEN column_name END)
      INTO l_expected_count, l_reference_count, l_reference
      FROM user_tab_cols
     WHERE table_name = p_table AND user_generated = 'YES' AND virtual_column = 'NO';
    IF l_reference_count <> 1 OR NOT (
      (l_expected_count = 49 AND l_reference = 'OCI_REFERENCENUMBER') OR
      (l_expected_count = 53 AND l_reference = 'X_REFERENCENUMBER')
    ) THEN
      RAISE_APPLICATION_ERROR(-20910, 'Expected a native 49- or 53-column FOCUS landing');
    END IF;
    IF l_row.get_size() <> l_expected_count THEN
      RAISE_APPLICATION_ERROR(-20913, 'Original JSON has a different field count from the native landing');
    END IF;
    FOR c IN (
      SELECT column_name, data_type, nullable, identity_column
      FROM user_tab_cols
      WHERE table_name = p_table AND user_generated = 'YES' AND virtual_column = 'NO'
      ORDER BY internal_column_id
    ) LOOP
      IF NOT REGEXP_LIKE(c.column_name, '^[A-Z][A-Z0-9_$#]*$')
         OR c.identity_column = 'YES' THEN
        RAISE_APPLICATION_ERROR(-20902, 'Column requires an explicit mapping: ' || c.column_name);
      END IF;
      IF NOT l_row.has(c.column_name) THEN
        RAISE_APPLICATION_ERROR(-20903, 'Original JSON is missing column ' || c.column_name);
      END IF;
      l_item := l_row.get(c.column_name);
      IF c.nullable = 'N' AND l_item.is_null THEN
        RAISE_APPLICATION_ERROR(-20904, 'Original row contains NULL in required column ' || c.column_name);
      END IF;
      l_count := l_count + 1;
      l_identifier := DBMS_ASSERT.ENQUOTE_NAME(c.column_name, FALSE);
      l_columns(l_count) := l_identifier;
      l_paths(l_count) := l_identifier || ' VARCHAR2(32767)';

      CASE
        WHEN c.column_name = l_reference THEN
          IF NOT l_item.is_string THEN
            RAISE_APPLICATION_ERROR(-20905, 'Original reference must be a JSON string');
          END IF;
          l_original_ref := l_row.get_string(l_reference);
          IF TRIM(l_original_ref) IS NULL OR LENGTHB(l_original_ref) > 512
             OR REGEXP_LIKE(l_original_ref, '[[:cntrl:]]') THEN
            RAISE_APPLICATION_ERROR(-20906, 'Original reference requires review');
          END IF;
          l_values(l_count) := literal(l_original_ref);
        WHEN c.data_type = 'JSON' THEN
          l_paths(l_count) := l_identifier || ' CLOB';
          IF l_item.is_object OR l_item.is_array THEN
            l_paths(l_count) := l_paths(l_count) || ' FORMAT JSON';
          END IF;
          l_values(l_count) := 'JSON(src.' || l_identifier || ')';
        WHEN c.data_type = 'CLOB' THEN
          l_paths(l_count) := l_identifier || ' CLOB';
          l_values(l_count) := 'src.' || l_identifier;
        WHEN c.data_type = 'NUMBER' THEN
          l_values(l_count) := 'OCI_FOCUS_REMED_NUMBER(src.' || l_identifier || ')';
          IF NOT l_item.is_null THEN
            DECLARE
              l_check NUMBER := OCI_FOCUS_REMED_NUMBER(l_row.get_string(c.column_name));
            BEGIN
              IF l_check IS NULL THEN
                RAISE_APPLICATION_ERROR(-20907, 'Original row has no numeric value in ' || c.column_name);
              END IF;
            END;
          END IF;
        WHEN REGEXP_LIKE(c.data_type, '^TIMESTAMP(\([0-9]+\))?$') THEN
          l_values(l_count) := 'OCI_FOCUS_REMED_TIMESTAMP(src.' || l_identifier || ')';
          IF NOT l_item.is_null THEN
            DECLARE
              l_check TIMESTAMP := OCI_FOCUS_REMED_TIMESTAMP(l_row.get_string(c.column_name));
            BEGIN
              IF l_check IS NULL THEN
                RAISE_APPLICATION_ERROR(-20908, 'Original row has no timestamp value in ' || c.column_name);
              END IF;
            END;
          END IF;
        WHEN c.data_type IN ('VARCHAR2','CHAR','NVARCHAR2','NCHAR') THEN
          l_values(l_count) := 'src.' || l_identifier;
        ELSE
          RAISE_APPLICATION_ERROR(-20909, 'Column type requires an explicit mapping: ' || c.column_name || ' ' || c.data_type);
      END CASE;
      l_paths(l_count) := l_paths(l_count) || ' PATH ' ||
        literal('$."' || c.column_name || '"') || ' ERROR ON ERROR ERROR ON EMPTY';
    END LOOP;

    SELECT JSON_SERIALIZE(p_original RETURNING CLOB ASCII ERROR ON ERROR)
      INTO l_json FROM dual;
    l_generated := TRUE;
    DBMS_OUTPUT.PUT_LINE('-- MANUAL_ID ' || p_id || ' | ' || p_table || ' | ' || l_count || ' columns');
    DBMS_OUTPUT.PUT_LINE('INSERT INTO ' || DBMS_ASSERT.ENQUOTE_NAME(p_table, FALSE) || ' (');
    FOR i IN 1 .. l_count LOOP
      l_separator := CASE WHEN i < l_count THEN ',' END;
      DBMS_OUTPUT.PUT_LINE('  ' || l_columns(i) || l_separator);
    END LOOP;
    DBMS_OUTPUT.PUT_LINE(')');
    DBMS_OUTPUT.PUT_LINE('SELECT');
    FOR i IN 1 .. l_count LOOP
      l_separator := CASE WHEN i < l_count THEN ',' END;
      DBMS_OUTPUT.PUT_LINE('  ' || l_values(i) || l_separator ||
        CASE WHEN l_columns(i) = DBMS_ASSERT.ENQUOTE_NAME(l_reference, FALSE) THEN ' -- EDITABLE REFERENCE' END);
    END LOOP;
    DBMS_OUTPUT.PUT_LINE('FROM JSON_TABLE(');
    WHILE l_pos <= DBMS_LOB.GETLENGTH(l_json) LOOP
      l_chunk := DBMS_LOB.SUBSTR(l_json, 400, l_pos);
      DBMS_OUTPUT.PUT_LINE(CASE WHEN l_pos = 1 THEN '  TO_CLOB(' ELSE '  || TO_CLOB(' END || literal(l_chunk) || ')');
      l_pos := l_pos + LENGTH(l_chunk);
    END LOOP;
    DBMS_OUTPUT.PUT_LINE('  , ''$'' ERROR ON ERROR COLUMNS (');
    FOR i IN 1 .. l_count LOOP
      l_separator := CASE WHEN i < l_count THEN ',' END;
      DBMS_OUTPUT.PUT_LINE('    ' || l_paths(i) || l_separator);
    END LOOP;
    DBMS_OUTPUT.PUT_LINE(')) src;');
    DBMS_OUTPUT.NEW_LINE;
    IF DBMS_LOB.ISTEMPORARY(l_json) = 1 THEN DBMS_LOB.FREETEMPORARY(l_json); END IF;
  EXCEPTION
    WHEN OTHERS THEN
      IF DBMS_LOB.ISTEMPORARY(l_json) = 1 THEN DBMS_LOB.FREETEMPORARY(l_json); END IF;
      IF l_generated THEN RAISE; END IF;
      DBMS_OUTPUT.PUT_LINE('-- MANUAL_ID ' || p_id || ' | review required | ' ||
        REPLACE(REPLACE(SQLERRM, CHR(13), ' '), CHR(10), ' '));
      DBMS_OUTPUT.NEW_LINE;
  END;
BEGIN
  FOR r IN (
    SELECT m.manual_id, m.raw_row_json, f.state AS file_state,
           (SELECT MAX(UPPER(TRIM(DBMS_LOB.SUBSTR(a.attribute_value, 128, 1))))
            FROM user_cloud_pipeline_attributes a
            WHERE a.pipeline_name = m.pipeline_name AND a.attribute_name = 'table_name') AS landing_table
    FROM oci_focus_remed_manual m
    LEFT JOIN oci_focus_remed_file f
      ON f.pipeline_name = m.pipeline_name AND f.generation_no = m.generation_no
     AND f.source_name_hash = m.source_name_hash
    WHERE m.resolution_status = 'PENDING'
    ORDER BY m.manual_id
  ) LOOP
    IF r.file_state = 'PARTIAL' THEN
      emit_insert(r.manual_id, r.landing_table, r.raw_row_json);
    ELSE
      DBMS_OUTPUT.PUT_LINE('-- MANUAL_ID ' || r.manual_id || ' | review required | file state: ' ||
        NVL(r.file_state, 'not recorded'));
    END IF;
  END LOOP;
END;
/
SPOOL OFF
SET DEFINE ON
