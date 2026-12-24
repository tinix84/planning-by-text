# Actual hours use a neutral CSV and a mapping file

Date: 2026-12-23.

Actual hours are imported from a CSV with date, person, work path and hours. A small mapping file per source system translates its columns and codes. We rejected an importer per system, because the system of record is not yet named (#26) and may differ between sites.

This refines ADR 0006. There must be one importer: any existing actuals import is extended with the person column and the mapping.
