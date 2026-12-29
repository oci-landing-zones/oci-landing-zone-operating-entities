-- Validate the selected year before installing any FOCUSPLATFORM modules.
SET SERVEROUTPUT ON SIZE UNLIMITED
@02_providers/OCI/00_ingestion/internal/00_discover_focus_source.sql

DECLARE
  L_FIRST_YEAR NUMBER := NVL(
    JSON_VALUE(:fp_install_config, '$.first_focus_year' RETURNING NUMBER ERROR ON ERROR),
    :source_first_year
  );
  L_CURRENT_YEAR PLS_INTEGER;
BEGIN
  SELECT EXTRACT(YEAR FROM SYSTIMESTAMP AT TIME ZONE 'UTC')
    INTO L_CURRENT_YEAR FROM DUAL;
  IF :source_first_year > L_CURRENT_YEAR THEN
    RAISE_APPLICATION_ERROR(-20981,
      'The configured FOCUS prefix contains only future years. Run configure again and select another prefix.');
  END IF;
  IF L_FIRST_YEAR < :source_first_year THEN
    RAISE_APPLICATION_ERROR(-20981,
      'First FOCUS year is set to ' || L_FIRST_YEAR ||
      '. The earliest available year under the configured prefix is ' || :source_first_year ||
      '. Run configure again and select ' || :source_first_year || ' or later.');
  END IF;
  IF L_FIRST_YEAR <> TRUNC(L_FIRST_YEAR) OR L_FIRST_YEAR NOT BETWEEN 1000 AND 9999
     OR L_FIRST_YEAR > L_CURRENT_YEAR THEN
    RAISE_APPLICATION_ERROR(-20981,
      'First FOCUS year must be a four-digit year no later than ' || L_CURRENT_YEAR ||
      '. Run configure again to select a valid year.');
  END IF;
  DBMS_OUTPUT.PUT_LINE('FOCUS Object Storage preflight passed: first year=' || L_FIRST_YEAR ||
    ', earliest available year=' || :source_first_year);
END;
/
