# Actual hours use a neutral CSV and a mapping file

Date: 2026-12-23.

Actual hours are imported from a CSV with date, person, work path and hours. A small mapping file per source system translates its columns and codes. We rejected an importer per system, because the system of record is not yet named (#26) and may differ between sites.

For now, the source is a simple Excel file with the columns Date, Person, Work item and Hours (decided 2026-12-24). It is converted to the CSV on import and needs no mapping file, so that part is not built. Excel rows have no entry ID. For each person, the file therefore replaces their earlier Excel rows between their first and last date in it. This catches corrected, moved and deleted rows without touching other people or periods.

This refines ADR 0006. There must be one importer: any existing actuals import is extended with the person column and the mapping.
