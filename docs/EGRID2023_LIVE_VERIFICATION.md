# Live eGRID2023 verification

On 6 December 2026 the signed-in home page at [zenitho.org](https://zenitho.org/) displayed the eGRID2023 electricity dashboard. Emergent recorded publish 14 with revision `81538b6`. The hosting workspace passed the full frontend production build and the 28-record dataset verification.

| Grid | Electricity (MWh) | Output rate (lb CO₂e/MWh) | Live estimate (metric tonnes CO₂e) |
| --- | ---: | ---: | ---: |
| U.S. average | 100 | 770.9 | 34.967 |
| CAMX / WECC California | 100 | 430.0 | 19.504 |

Both estimates use purchased electricity × the published output rate × 0.45359237 ÷ 1,000. A zero input returned zero. A negative input displayed a validation message. The live CSV was byte-identical to the capstone extract, including all 27 subregions and the national benchmark.

![U.S. average at 100 MWh](screenshots/SpendLens_Live_eGRID2023_US_100MWh.jpg)

![CAMX at 100 MWh](screenshots/SpendLens_Live_eGRID2023_CAMX_100MWh.jpg)

[Live CSV](https://zenitho.org/assets/eGRID2023_US_Subregion_CO2e_Factors-DyyeJGRQ.csv) · [EPA eGRID2023 Summary Tables, Revision 2, Table 1](https://www.epa.gov/system/files/documents/2025-06/summary_tables_rev2.pdf#page=2).
