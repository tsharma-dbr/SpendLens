# SpendLens electricity meter review

An importable n8n workflow for monthly U.S. purchased-electricity readings. It converts kWh or MWh into location-based Scope 2 emissions using the same 28 EPA eGRID2023 factors as the SpendLens electricity dashboard. It returns facility and monthly totals, the contributing readings and an exception list in one downloadable JSON report.

## Run the included example

1. Open an n8n workspace and choose **Import from File** in the workflow menu. Select **SpendLens_eGRID_Meter_Review.json**.
2. Select **Execute Workflow** to run **Run sample batch**. The sample is embedded, so you can run it before connecting a data source.
3. Open **Return report and attachment**. The **JSON** tab shows the report. On the **Binary** tab, download the file under **report**.

The sample uses seven synthetic readings. Three pass and four require review. The accepted readings total **200 MWh and 54.472 metric tonnes CO₂e**. WEST uses 100,000 kWh in CAMX and contributes 19.504 tonnes. HQ uses the U.S. benchmark for 100 MWh and contributes 34.967 tonnes. EAST records zero. The workflow totals full-precision values before rounding, so the displayed total can differ from the sum of the rounded facility values.

## Automate a real batch

In a calling n8n workflow, read your authorized meter export, assemble **one n8n item** with the fields below and pass it to **Execute Sub-workflow**. Select the imported SpendLens workflow as the target, send the batch once, and wait for it to finish. The **Receive meter batch** trigger accepts the incoming item. For monthly operation, put the schedule and your data-source credentials in the calling workflow. Keep that caller and the target under the same owner. Publish the target if your n8n version requires a published sub-workflow.

The delivered workflow uses built-in n8n nodes, has no outbound integration, and is inactive on import. Running it requires access to an n8n workspace. The SpendLens evaluator ZIP also provides its separate offline dashboard and verifier.

```json
{
  "batch_id": "BILLS-2023-09",
  "records": [
    {"facility_id": "WEST", "meter_id": "MAIN", "period": "2023-09",
     "egrid_code": "CAMX", "electricity": 100000, "unit": "kWh"}
  ]
}
```

| Input | Validation |
|---|---|
| `batch_id` | 1–80 characters, starting with a letter or digit. Periods, hyphens and underscores are permitted. The ID is included in the output filename. |
| `records` | An array of up to 5,000 monthly meter readings per execution. |
| `facility_id`, `meter_id` | Same character set as the batch ID. Identifiers are trimmed and converted to uppercase before duplicate detection. |
| `period` | A calendar month in `YYYY-MM` form. |
| `egrid_code` | One of the 27 packaged U.S. subregions, or explicit `US` for the national benchmark. An unknown code goes to review. |
| `electricity`, `unit` | A nonnegative finite number or unsigned decimal string, up to JavaScript's maximum safe integer. Units are `kWh` or `MWh`, case-insensitive. Zero is valid. |

**Duplicate handling.** The key is facility, meter and month. All occurrences of a repeated key within a batch go to the exception list, even if one of the quantities is invalid. Aggregate interval readings to meter-month first. If splitting a large input, keep identical keys in the same batch. This workflow keeps no cross-run ledger. When storing reports downstream, use the batch ID as the write key if a rerun should replace an earlier report.

## Interpret the report

| Status | Meaning |
|---|---|
| `complete` | Every reading passed. |
| `review_required` | Some readings passed. Totals cover accepted readings only. |
| `no_valid_readings` | All readings were quarantined. Zero accepted tonnes in this case does not establish zero consumption. |
| `empty_batch` | The caller supplied an empty array. |

A malformed batch envelope or a batch larger than 5,000 stops with an error. Row errors retain the source row number (starting at 1) and reason codes. Use `coverage` to reconcile received, accepted and quarantined counts. The report identifies every use of the national benchmark. Its `basis` field identifies the data year, source and calculation.

**Calculation.** Metric tonnes CO₂e = MWh × output factor in lb CO₂e/MWh × 0.45359237 ÷ 1,000. The packaged factors use the project's one-decimal-place rate precision. The workflow always uses data year 2023 even if the reading month falls in another year. Match the facility's physical grid and factor year to your reporting policy. It estimates location-based electricity emissions and excludes contractual instruments and transmission losses. [EPA eGRID2023 Summary Tables, Revision 2, Table 1](https://www.epa.gov/system/files/documents/2025-06/summary_tables_rev2.pdf#page=2)

## Reproduce the checks

Compare the manual execution with **Example_Review_Report.json**. **Example_Meter_Batch.json** contains the corresponding caller input. If Node.js is installed, run `node verify_workflow.cjs` in this directory to exercise the JavaScript embedded in the workflow against the sample, all 28 factors, invalid and duplicate records, zero consumption, multiple months and a 5,000-reading batch.

[n8n workflow import and export](https://docs.n8n.io/workflows/export-import/) · [n8n sub-workflows](https://docs.n8n.io/flow-logic/subworkflows/)
