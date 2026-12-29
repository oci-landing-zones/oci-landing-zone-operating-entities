-- Select native source fields before compiling ingestion or tag-value code.
-- The Python configuration requires an explicit 49 or 53; no format is guessed.
SET DEFINE OFF VERIFY OFF SERVEROUTPUT ON SIZE UNLIMITED
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK
DECLARE
  J JSON_OBJECT_T := JSON_OBJECT_T.PARSE(:fp_install_config);
  L_VALUE JSON_ELEMENT_T;
  L_COLUMNS PLS_INTEGER;
BEGIN
  IF NOT J.HAS('focus_column_count') THEN
    RAISE_APPLICATION_ERROR(-20900,'focus_column_count is required: choose 49 or 53');
  END IF;
  L_VALUE := J.GET('focus_column_count');
  IF NOT L_VALUE.IS_NUMBER THEN
    RAISE_APPLICATION_ERROR(-20900,'focus_column_count must be the integer 49 or 53');
  END IF;
  IF J.GET_NUMBER('focus_column_count') NOT IN (49,53) THEN
    RAISE_APPLICATION_ERROR(-20900,'Unsupported column count. Please contact Oracle for assistance.');
  END IF;
  L_COLUMNS := J.GET_NUMBER('focus_column_count');
  EXECUTE IMMEDIATE 'ALTER SESSION SET PLSQL_CCFLAGS = ''finops_focus_columns:'||L_COLUMNS||'''';
  DBMS_OUTPUT.PUT_LINE('OCI FOCUS 1.0 source columns='||L_COLUMNS);
END;
/
