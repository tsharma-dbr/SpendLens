# SpendLens evaluator edition

Tridip Sharma · Roll number 2414517108

[Download the evaluator ZIP](Tridip_Sharma_2414517108_SpendLens_Capstone_Evaluator.zip?raw=1) · [SHA-256 checksum](Tridip_Sharma_2414517108_SpendLens_Capstone_Evaluator.zip.sha256)

Extract the complete archive and open `Project Files/START HERE.txt`. The folder includes the capstone source, final report, presentation, data, database, and screenshots.

## Batch 5 submission form

Project 06 is Business Cost and Sustainability Advisor. The [final report](SpendLens_Final_Report_Live_Verified_2026-12-06.pdf) contains the submission form on page 29 and evaluator checklist on page 30. The [three-page overview](Project_Overview.pdf) and full ZIP include the new ERCT screenshot.

## Watch the project film

[Watch or download the 45-second SpendLens MP4](SpendLens_Project_Film.mp4?raw=1). The narrated portrait film shows the live electricity comparison, the n8n meter-review workflow, and the result of the included seven-reading batch. The same video is inside the ZIP under `Project Files/SpendLens_Project_Film.mp4`.

## Technical specifications

The [evaluator start guide](EVALUATOR_START_HERE.txt) is also included at the top of `Project Files/START HERE.txt` inside the ZIP. Allow 125 MB of free disk space. The Windows verifier used 121 MiB of RAM in testing. Allow 256 MiB of available RAM for the verifier in addition to the OS and browser.

The bundled verifier targets Windows 10/11 on Intel or AMD x64. For macOS, Linux or Windows ARM64, use Python 3.10+ with SQLite support. The offline dashboard requires a JavaScript-enabled desktop browser and was tested in Microsoft Edge. Both evaluation paths run without credentials or internet after download.

## Run the electricity dashboard

Open `Open SpendLens dashboard.html` in a desktop browser. The packaged view runs the project's React electricity component with the 2023 EPA factors entirely on disk. At 100 MWh the U.S. benchmark returns 34.967 tonnes CO₂e and CAMX returns 19.504. The CSV download works offline.

## Run the optional n8n automation

Open `Project Files/n8n_automation/README.md` in the extracted package. Import `SpendLens_eGRID_Meter_Review.json` into n8n to validate monthly meter readings and download a facility-level emissions report. The included example reconciles seven input readings into three accepted rows and four exceptions.

## Verify the evidence

On Windows x64, double-click `Verify on Windows.cmd`. The Python runtime and both spreadsheet libraries are included. With a local Python 3.10+ installation on macOS or Linux, run `python3 -I -S verify_project.py` in the same folder. A successful run prints `PASS  All offline checks completed.` and writes a JSON result and detailed validation report into a new folder under `Evaluation results`. Each run reads the submitted inputs and executes the checks again.

The fresh extraction passed for all 50,030 synthetic transactions, 23 anomaly records, 24 reconciled months and 28 EPA rates. The original carbon engine and the statistical test were checked against the data, including the reported Spearman coefficient of 0.6235 and circular-shift p value of 0.0417. The offline view also passed in Microsoft Edge with networking disabled. The full hosted workspace uses MongoDB and Clerk. AI and billing integrations need their service credentials.

The SHA-256 of the complete download is `61cff43bea018ddfecedf3bc9def3c60be5ea2b21d3ec42696a46fa493275d77`.
