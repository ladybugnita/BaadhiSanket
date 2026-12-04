
from __future__ import annotations

import argparse

from baadhi import clean, evaluate, fetch, rainfc, train


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--skip-download", action="store_true")
    ap.add_argument("--no-db", action="store_true")
    args = ap.parse_args()

    if not args.skip_download:
        fetch.download_all()
    df = clean.clean_all()
    train.train_all(df)
    evaluate.evaluate_all()
    rainfc.train_rainfc(df)      
    rainfc.evaluate_rainfc()
    if not args.no_db:
        from baadhi import db
        db.load_all()
    print("[rebuild] done. Results table: data/processed/results_table.md")


if __name__ == "__main__":
    main()
