#!/usr/bin/env python3
"""Generate reviewed IPA candidates for Hebrew Verb Builder forms with Phonikud."""

import argparse
import json
from pathlib import Path

from phonikud import phonemize
from phonikud_onnx import Phonikud


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--schema", choices=("modern", "plain"), default="plain")
    args = parser.parse_args()

    source = json.loads(args.input.read_text(encoding="utf-8"))
    model = Phonikud(str(args.model))
    results = []
    for form in source.get("forms", []):
        text = form.get("text", "")
        try:
            vocalized = model.add_diacritics(text)
            results.append({
                "formKey": form["formKey"],
                "vocalized": vocalized,
                "phonemes": phonemize(vocalized, schema=args.schema),
            })
        except Exception as error:
            results.append({
                "formKey": form.get("formKey", ""),
                "error": str(error),
            })

    args.output.write_text(
        json.dumps({"source": "phonikud", "forms": results}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
