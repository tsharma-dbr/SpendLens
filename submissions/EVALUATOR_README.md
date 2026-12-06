# SpendLens evaluator edition

Tridip Sharma · Roll number 2414517108

[Download the evaluator ZIP](Tridip_Sharma_2414517108_SpendLens_Capstone_Evaluator.zip?raw=1) · [SHA-256 checksum](Tridip_Sharma_2414517108_SpendLens_Capstone_Evaluator.zip.sha256)

Extract the complete archive and open `Project Files/START HERE.txt`. The folder includes the capstone source, final report, presentation, data, database, and screenshots.

## Run the electricity dashboard

Open `Open SpendLens dashboard.html` in a desktop browser. The packaged view runs the project's React electricity component with the 2023 EPA factors entirely on disk. At 100 MWh the U.S. benchmark returns 34.967 tonnes CO₂e and CAMX returns 19.504. The CSV download works offline.

## Verify the evidence

On Windows x64, double-click `Verify on Windows.cmd`. The Python runtime and both spreadsheet libraries are included. With a local Python 3.10+ installation on macOS or Linux, run `python3 -I -S verify_project.py` in the same folder. A successful run prints `PASS  All offline checks completed.` and writes a JSON result and detailed validation report into a new folder under `Evaluation results`. Each run reads the submitted inputs and executes the checks again.

The fresh extraction passed for all 50,030 synthetic transactions, 23 anomaly records, 24 reconciled months and 28 EPA rates. The original carbon engine and the statistical test were checked against the data, including the reported Spearman coefficient of 0.6235 and circular-shift p value of 0.0417. The offline view also passed in Microsoft Edge with networking disabled. The full hosted workspace uses MongoDB and Clerk. AI and billing integrations need their service credentials.

The SHA-256 of the complete download is `f174bad9db10c848ea0e94b733821e35915710b459797588fe21f5a6d87269a6`.
