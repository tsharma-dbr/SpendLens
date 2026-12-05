# EPA eGRID2023 in SpendLens

The authenticated workspace opens **Electricity emissions** at `/` and `/mobile`. EPA eGRID2023 is the primary dataset for this view. Select a regional electricity grid, enter purchased electricity in MWh and read the estimated metric tonnes of CO₂ equivalent. The factors work independently of the transaction database. Select **Spend dashboard** or a transaction dataset for the procurement dashboard at `/spend`.

## Coverage and method

The dashboard uses the annual total output CO₂e rates in Table 1 of the U.S. EPA eGRID2023 Summary Tables, Revision 2, released 12 June 2025. It covers 27 subregions and the separately published U.S. aggregate. The grid supplying the facility determines the relevant factor. The national value is a fallback when its grid is unknown. These are historical 2023 average rates. Time-of-use, grid losses, market-based contractual claims and avoided emissions require other inputs.

Metric tonnes CO₂e = purchased electricity (MWh) × output rate (lb CO₂e/MWh) × 0.45359237 (kg/lb) ÷ 1,000 (kg/t).

| Scenario at 100 MWh | Output rate (lb CO₂e/MWh) | Estimated t CO₂e |
| --- | ---: | ---: |
| U.S. average | 770.9 | 34.967 |
| CAMX, WECC California | 430.0 | 19.504 |

Quantities in these examples are illustrative. Spend and invoice amounts cannot establish electricity consumption. Earlier report sections and the validation appendix describe the dataset's former reference role. This release makes that same verified extract the primary electricity dataset.

## Reproduce the data check

Run `python tests/verify_egrid2023.py` from the source root with Python 3. The check verifies the official rate fingerprint, region codes, classification, units and the display dataset against the CSV. Where the packaged SQLite database is present it checks its rates too. The CSV is downloadable in the dashboard. Its region descriptions are project annotations. The analytical rate and code mapping was checked against the [EPA source table](https://www.epa.gov/system/files/documents/2025-06/summary_tables_rev2.pdf#page=2). [EPA summary data and release history](https://www.epa.gov/egrid/summary-data).
