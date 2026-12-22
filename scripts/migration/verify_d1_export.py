#!/usr/bin/env python3
"""Compare a private D1 export with the locally verified snapshot (no network)."""
import argparse
import sqlite3
from pathlib import Path

def quote(name):
    return '"' + name.replace('"','""') + '"'

def verify(expected, sql_file):
    original=sqlite3.connect(expected.resolve().as_uri()+"?mode=ro",uri=True)
    remote=sqlite3.connect(":memory:")
    remote.executescript(sql_file.read_text(encoding="utf-8"))
    tables=[x[0] for x in original.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
    for name in tables:
        t=quote(name)
        expected_cols=original.execute("PRAGMA table_info("+t+")").fetchall()
        remote_cols=remote.execute("PRAGMA table_info("+t+")").fetchall()
        if expected_cols!=remote_cols:
            raise ValueError("Column mismatch for "+name)
        keys=sorted((x[5],x[1]) for x in expected_cols if x[5])
        if not keys:
            raise ValueError("Missing primary key for "+name)
        q="SELECT * FROM "+t+" ORDER BY "+",".join(quote(k) for _,k in keys)
        if original.execute(q).fetchall()!=remote.execute(q).fetchall():
            raise ValueError("Data mismatch for "+name)
    if remote.execute("PRAGMA foreign_key_check").fetchall():
        raise ValueError("Foreign key mismatch")
    return len(tables)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("validated_sqlite",type=Path)
    p.add_argument("export_sql",type=Path)
    args=p.parse_args()
    print("Matched all rows across",verify(args.validated_sqlite,args.export_sql),"tables; foreign keys checked.")
