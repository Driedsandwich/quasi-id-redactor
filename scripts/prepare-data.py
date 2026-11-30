"""Prepare reproducible local benchmark inputs. Python standard library only."""

import argparse
from collections import Counter
import hashlib
from itertools import product
import json
from pathlib import Path
from string import Formatter
import zipfile


def rank(value):
    return hashlib.sha256(f"quasi-id-redactor-v1|{value}".encode()).hexdigest()


def sha256(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def utf16_len(value):
    return len(value.encode("utf-16-le")) // 2


def prepare_pii(path):
    rows = []
    with path.open(encoding="utf-8") as source:
        for line in source:
            record = json.loads(line)
            if record["language"] == "en":
                rows.append(record)
    rows.sort(key=lambda row: rank(row["id"]))
    uniform_ids = {row["id"] for row in rows[:600]}
    selected_ids = set(uniform_ids)
    strata = ("COMPANYNAME", "CITY", "JOBTITLE")
    counts = Counter()

    def present(row):
        return {label["label"] for label in row["privacy_mask"]}

    for row in rows[:600]:
        counts.update(present(row))
    for label in strata:
        for row in rows:
            if counts[label] >= 120:
                break
            if row["id"] in selected_ids or label not in present(row):
                continue
            selected_ids.add(row["id"])
            counts.update(present(row))

    sample = []
    for row in rows:
        if row["id"] not in selected_ids:
            continue
        text = row["source_text"]
        gold = []
        for item in row["privacy_mask"]:
            start, end = item["start"], item["end"]
            assert 0 <= start < end <= len(text) and text[start:end] == item["value"], row["id"]
            gold.append({
                "label": item["label"],
                "start": utf16_len(text[:start]),
                "end": utf16_len(text[:end]),
            })
        sample.append({
            "id": row["id"], "text": text, "gold": gold, "uniform": row["id"] in uniform_ids,
        })

    meta = {
        "source": "ai4privacy/pii-masking-200k at 7c22e6816b8fc24b7781e9f4e22016c698842dd0",
        "source_sha256": sha256(path), "source_rows": len(rows),
        "sample_rows": len(sample), "uniform_rows": len(uniform_ids),
        "strata_documents": {label: counts[label] for label in strata},
        "sample_id_sha256": hashlib.sha256(
            ",".join(str(row["id"]) for row in sample).encode()
        ).hexdigest(),
    }
    return sample, meta


# Privacy attacker matches a subset of observable fields by equality in
# the reference population. A row can only be linked if that key is unique.
def all_match_counts(population):
    fields = range(4)
    return [
        Counter(tuple(row[i] for i in fields if bits & (1 << i)) for row in population)
        for bits in range(16)
    ]


def minimal_unique_profiles(population, limit):
    fields = range(4)
    projected = all_match_counts(population)
    found = []
    for row in sorted(set(population), key=lambda row: rank(repr(row))):
        counts = [
            counter[tuple(row[i] for i in fields if bits & (1 << i))]
            for bits, counter in enumerate(projected)
        ]
        # All the clues together identify one row. Every clue is necessary.
        if counts[15] == 1 and all(counts[15 ^ (1 << i)] > 1 for i in fields):
            found.append((row, counts))
        if len(found) == limit:
            break
    assert len(found) == limit, (len(found), limit)
    return found


def contextual_record(suite, variant, fields, template, counts):
    text = ""
    clues = []
    for literal, field, _, _ in Formatter().parse(template):
        text += literal
        if field is None:
            continue
        index = int(field)
        start = utf16_len(text)
        text += fields[index]
        clues.append({"index": index, "start": start, "end": utf16_len(text)})
    assert len(clues) == 4 and counts[15] == 1
    return {"suite": suite, "variant": variant, "text": text, "clues": clues, "match_counts": counts}


education_names = {
    "Preschool": "preschool", "1st-4th": "elementary schooling through fourth grade",
    "5th-6th": "elementary schooling through sixth grade", "7th-8th": "middle school",
    "9th": "ninth grade", "10th": "tenth grade", "11th": "eleventh grade", "12th": "twelfth grade",
    "HS-grad": "a high school diploma", "Some-college": "some college",
    "Assoc-voc": "a vocational associate degree", "Assoc-acdm": "an academic associate degree",
    "Bachelors": "a bachelor's degree", "Masters": "a master's degree",
    "Prof-school": "a professional degree", "Doctorate": "a doctorate",
}
job_names = {
    "Tech-support": "technical support", "Craft-repair": "skilled repair",
    "Other-service": "general service work", "Sales": "sales", "Exec-managerial": "management",
    "Prof-specialty": "specialist work", "Handlers-cleaners": "handling and cleaning",
    "Machine-op-inspct": "operating and inspecting machinery", "Adm-clerical": "clerical administration",
    "Farming-fishing": "farming or fishing", "Transport-moving": "transport and moving",
    "Priv-house-serv": "private household service", "Protective-serv": "protective services",
    "Armed-Forces": "military service",
}
employer_names = {
    "Private": "a private employer", "Self-emp-not-inc": "an unincorporated business they run",
    "Self-emp-inc": "an incorporated business they run", "Federal-gov": "the federal government",
    "Local-gov": "local government", "State-gov": "state government",
    "Without-pay": "an organization without pay", "Never-worked": "no past employers",
}


def prepare_adult(path):
    population = []
    with zipfile.ZipFile(path) as source:
        for name in ("adult.data", "adult.test"):
            for line in source.read(name).decode().splitlines():
                parts = [value.strip() for value in line.split(",")]
                if len(parts) == 15 and "?" not in (parts[1], parts[3], parts[6]):
                    population.append((parts[0], parts[3], parts[6], parts[1]))
    records = []
    for (age, education, job, employer), counts in minimal_unique_profiles(population, 64):
        fields = (age, education_names[education], job_names[job], employer_names[employer])
        records.extend([
            contextual_record("adult", "explicit", fields,
                              "A {0}-year-old with {1} does {2} for {3}.", counts),
            contextual_record("adult", "indirect", fields,
                              "After completing {1}, someone went into {2} with {3}. They turn {0} this week.", counts),
        ])
    return records, {"population_rows": len(population), "source_sha256": sha256(path)}


def prepare_teachers():
    population = []
    for profile in product(
        range(1, 5), ("corner", "middle", "end"),
        ("math", "science", "history", "music", "art", "physics"),
        ("new", "returning", "long-serving"),
    ):
        population.extend([profile] * (2 if int(rank(repr(profile)), 16) % 5 == 0 else 1))

    explicit_floor = {1: "first-floor", 2: "second-floor", 3: "third-floor", 4: "fourth-floor"}
    explicit_tenure = {"new": "newly appointed", "returning": "returning", "long-serving": "long-serving"}
    indirect_tenure = {"new": "started this term", "returning": "came back this term",
                       "long-serving": "has taught here for years"}
    indirect_room = {"corner": "where the halls meet", "middle": "halfway along the corridor",
                     "end": "past the last door"}
    records = []
    for (floor, room, subject, tenure), counts in minimal_unique_profiles(population, 48):
        records.extend([
            contextual_record("teacher_roster", "explicit",
                              (explicit_floor[floor], room, subject, explicit_tenure[tenure]),
                              "The {3} {2} teacher lives in the {0} {1} apartment.", counts),
            contextual_record("teacher_roster", "indirect",
                              (str(floor), indirect_room[room], subject, indirect_tenure[tenure]),
                              "The resident {1} on level {0} teaches {2} and {3}.", counts),
        ])
    return records, {"population_rows": len(population), "distinct_profiles": len(set(population))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ai4privacy", type=Path)
    parser.add_argument("adult_zip", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    pii, pii_meta = prepare_pii(args.ai4privacy)
    adult, adult_meta = prepare_adult(args.adult_zip)
    teachers, teacher_meta = prepare_teachers()
    meta = {"pii": pii_meta, "adult": adult_meta, "teacher_roster": teacher_meta}
    payload = {"meta": meta, "pii": pii, "context": adult + teachers}
    args.output.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({**meta, "context_examples": len(adult + teachers)}, indent=2))


if __name__ == "__main__":
    main()
