#!/usr/bin/env python3
"""Convert the private Supabase logical snapshot into a verified, isolated D1 import.

Run locally. Do not commit the input or output. No cloud calls or production writes.
The result is an import/staging schema, not a replacement for application RLS.
"""
import argparse
import collections
import json
import pathlib
import re
import sqlite3
import hashlib
import os

def load_json(root, name):
    return json.loads((root / name).read_text(encoding="utf-8"))

def identifier(value):
    if not re.fullmatch(r"[a-zA-Z_][a-zA-Z_0-9]*", value):
        raise ValueError("Unexpected identifier: " + value)
    return '"' + value + '"'

def target(schema, table):
    return table if schema == "public" else schema + "_" + table

def convert(value):
    if isinstance(value, (list, dict)):
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    if isinstance(value, bool):
        return int(value)
    return value

def literal(value):
    if value is None:
        return "NULL"
    if isinstance(value, (int, float)):
        return repr(value)
    return "CAST(X'" + value.encode("utf-8").hex() + "' AS TEXT)"

def chunks(value):
    # A UTF-8 character needs up to four bytes; each hex-encoded SQL statement
    # stays below D1's 100 KB statement length cap.
    return (value[i:i + 10000] for i in range(0, len(value), 10000))

def data_rows(root, schema, table):
    pattern = "chapters-*.jsonl" if table == "book_chapters" else schema+"."+table+"-*.jsonl"
    for path in sorted(root.glob(pattern)):
        with path.open(encoding="utf-8") as f:
            for line in f:
                if line.strip():
                    yield json.loads(line)

def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument("snapshot", type=pathlib.Path)
    parser.add_argument("output", type=pathlib.Path)
    args = parser.parse_args()
    root, out = args.snapshot, args.output
    out.mkdir(mode=0o700, parents=True, exist_ok=False)
    cols = collections.defaultdict(list)
    for c in load_json(root, "schema-columns.json"):
        cols[(c["table_schema"], c["table_name"])].append(c)
    constraints = collections.defaultdict(list)
    for c in load_json(root, "schema-constraints.json"):
        constraints[(c["schema"], c["table_name"])].append(c["definition"])
    expected = {item["name"]:item["n"] for item in load_json(root,"inventory.json")}
    users = load_json(root, "auth-users.json")
    identities = load_json(root, "auth-identities.json")
    schema = [
        'CREATE TABLE "auth_users" ("id" TEXT PRIMARY KEY NOT NULL);',
        'CREATE TABLE "auth_identities" ("provider" TEXT NOT NULL, "subject" TEXT NOT NULL, "user_id" TEXT NOT NULL REFERENCES "auth_users"("id") ON DELETE CASCADE, PRIMARY KEY ("provider","subject"));',
    ]
    dependencies = {}
    pks = {}
    deferred = []
    for key, fields in cols.items():
        name = target(*key)
        definitions = []
        refs = set()
        for c in fields:
            typ = c["data_type"]
            kind = "INTEGER" if typ in ("integer","bigint","smallint","boolean") else "REAL" if typ in ("real","double precision","numeric") else "TEXT"
            definitions.append(identifier(c["column_name"])+" "+kind+(" NOT NULL" if c["is_nullable"]=="NO" else ""))
        for definition in constraints[key]:
            if definition.startswith("PRIMARY KEY "):
                pks[name] = [x.strip().strip('"') for x in definition.split("(",1)[1].rsplit(")",1)[0].split(",")]
                definitions.append(definition)
            elif definition.startswith("UNIQUE "):
                definitions.append(definition)
            elif definition.startswith("FOREIGN KEY "):
                def ref(match):
                    refname=match.group(1).replace('"',"")
                    parts=refname.split(".")
                    dest=target(parts[0],parts[1]) if len(parts)==2 else target("public",parts[0])
                    refs.add(dest)
                    return "REFERENCES "+identifier(dest)
                converted=re.sub(r"REFERENCES\s+([a-zA-Z0-9_.\"]+)",ref,definition)
                definitions.append(converted)
            else:
                deferred.append({"table":name,"constraint":definition})
        if name=="private_member_roles":
            definitions.append("CHECK (role IN ('owner','admin','member'))")
        if name in ("books","publications"):
            definitions.append("CHECK (status IN ('draft','published'))")
        schema.append("CREATE TABLE "+identifier(name)+" ("+", ".join(definitions)+");")
        dependencies[name]=refs
    schema += [
        'CREATE INDEX "books_status_idx" ON "books" ("status","title");',
        'CREATE INDEX "publications_status_idx" ON "publications" ("status","created_at");',
        'CREATE INDEX "community_posts_author_idx" ON "community_posts" ("author_id","created_at");',
        'CREATE INDEX "community_notifications_recipient_idx" ON "community_notifications" ("recipient_id","created_at");',
    ]
    order=["auth_users","auth_identities"]
    pending=dict(dependencies)
    while pending:
        eligible=sorted(k for k,v in pending.items() if v.issubset(order))
        if not eligible:
            raise ValueError("Foreign-key dependency cycle: "+", ".join(pending))
        order.extend(eligible)
        for k in eligible:
            del pending[k]
    by_name={target(*key): key for key in cols}
    rows_by_name={"auth_users":[{"id":u["id"]} for u in users],
                  "auth_identities":[{"provider":i["provider"],"subject":i["provider_id"],"user_id":i["user_id"]} for i in identities]}
    pks.update({"auth_users":["id"],"auth_identities":["provider","subject"]})
    db=sqlite3.connect(out/"validated.sqlite")
    db.execute("PRAGMA foreign_keys=ON")
    db.executescript("\n".join(schema))
    counts={}
    with (out/"d1-import.sql").open("w",encoding="utf-8") as sql:
        sql.write("\n".join(schema)+"\n")
        for name in order:
            rows=rows_by_name[name] if name in rows_by_name else data_rows(root,*by_name[name])
            count=0
            for raw in rows:
                row={k:convert(v) for k,v in raw.items()}
                keys=list(row)
                names=",".join(identifier(k) for k in keys)
                db.execute("INSERT INTO "+identifier(name)+" ("+names+") VALUES ("+",".join("?" for _ in keys)+")",list(row.values()))
                # Each large value is inserted empty and appended in bounded SQL fragments.
                long={k:v for k,v in row.items() if isinstance(v,str) and len(v.encode("utf-8"))>12000}
                base={k:("" if k in long else v) for k,v in row.items()}
                statement="INSERT INTO "+identifier(name)+" ("+names+") VALUES ("+",".join(literal(base[k]) for k in keys)+");"
                if len(statement.encode())>=100000:
                    raise ValueError("Row statement too large in "+name)
                sql.write(statement+"\n")
                where=" AND ".join(identifier(k)+"="+literal(row[k]) for k in pks[name])
                for k,v in long.items():
                    if k in pks[name]:
                        raise ValueError("Oversized primary key")
                    for piece in chunks(v):
                        sql.write("UPDATE "+identifier(name)+" SET "+identifier(k)+"="+identifier(k)+"||"+literal(piece)+" WHERE "+where+";\n")
                count+=1
            if name in by_name:
                k=by_name[name]
                if count!=expected[".".join(k)]:
                    raise ValueError("Incomplete source rows for "+name)
            counts[name]=count
        db.commit()
    if db.execute("PRAGMA foreign_key_check").fetchall():
        raise ValueError("Foreign-key validation failed")
    # Replay the actual SQL, not just the parameterised database, and compare rows.
    replay=sqlite3.connect(":memory:")
    replay.execute("PRAGMA foreign_keys=ON")
    replay.executescript((out/"d1-import.sql").read_text(encoding="utf-8"))
    for name,count in counts.items():
        table=identifier(name)
        if replay.execute("SELECT count(*) FROM "+table).fetchone()[0]!=count:
            raise ValueError("SQL replay count mismatch "+name)
        ordering=",".join(identifier(k) for k in pks[name])
        q="SELECT * FROM "+table+" ORDER BY "+ordering
        if db.execute(q).fetchall()!=replay.execute(q).fetchall():
            raise ValueError("SQL replay data mismatch "+name)
    if replay.execute("PRAGMA foreign_key_check").fetchall():
        raise ValueError("SQL replay foreign-key validation failed")
    (out/"validation.json").write_text(json.dumps({"counts":counts,"sql_sha256":hashlib.sha256((out/"d1-import.sql").read_bytes()).hexdigest(),"deferred_postgres_checks":deferred,"status":"validated_local_not_deployed"},indent=2,ensure_ascii=False))
    # Firebase Admin SDK importUsers payload, with the original UUID as Firebase UID.
    byuser=collections.defaultdict(list)
    for i in identities:
        if i["provider"]=="google":
            byuser[i["user_id"]].append({"providerId":"google.com","uid":i["provider_id"]})
    firebase=[]
    for u in users:
        entry={"uid":u["id"],"emailVerified":bool(u["email_confirmed_at"])}
        if u.get("email"):
            entry["email"]=u["email"]
        if byuser[u["id"]]:
            entry["providerData"]=byuser[u["id"]]
        firebase.append(entry)
    (out/"firebase-users-private.json").write_text(json.dumps(firebase,indent=2,ensure_ascii=False))
    print("Validated",sum(counts.values()),"records in",len(counts),"tables; no cloud writes.")

if __name__=="__main__":
    main()
