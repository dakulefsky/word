"""Prepare a personal-PC download from the exact verified Windows installer."""
import base64
import hashlib
import json
from pathlib import Path
import shutil
import sys

SOURCE_RUN = 49293402129
SOURCE_COMMIT = "572f22d6b8562045f0427d240752bb73b10f6e53"
INSTALLER_NAME = "Sefer-Suite-Complete-0.2.0-candidate.exe"
INSTALLER_SHA256 = "bef38c339c388e8a56a9a833462c48e5cfc8832067f86fbafa66cd773e7f5317"
INSTALLER_BYTES = 1232910336


def exactly_one(root, name):
    matches = list(root.rglob(name))
    if len(matches) != 1 or not matches[0].is_file():
        raise ValueError(f"Expected exactly one {name}")
    return matches[0]


def digest(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def prepare(root, output, run_file, policy_file):
    run = json.loads(run_file.read_text(encoding="utf-8"))
    if (run.get("id") != SOURCE_RUN or run.get("head_sha") != SOURCE_COMMIT
            or run.get("head_branch") != "suite-foundation"
            or run.get("path") != ".github/workflows/suite-installer-review.yml"
            or run.get("status") != "completed" or run.get("conclusion") != "success"):
        raise ValueError("Source is not the pinned successful Windows verification run")
    response = json.loads(policy_file.read_text(encoding="utf-8"))
    policy = json.loads(base64.b64decode(response["content"]))
    if policy != {"schemaVersion": 1, "edition": "suite-1", "mode": "review-candidate", "publicKeys": {}}:
        raise ValueError("The verified source must use review mode without activation keys")
    result = json.loads(exactly_one(root, "result.json").read_text(encoding="utf-8-sig"))
    if result.get("status") != "passed":
        raise ValueError("Native Windows integration result did not pass")
    installer = exactly_one(root, INSTALLER_NAME)
    if installer.stat().st_size != INSTALLER_BYTES or digest(installer) != INSTALLER_SHA256:
        raise ValueError("Installer does not match the previously inspected, tested binary")
    # Refuse to mix an old package with a newly prepared one.
    output.mkdir(parents=True, exist_ok=False)
    target = output / "Sefer-Suite-Personal-Setup.exe"
    shutil.copyfile(installer, target)
    if digest(target) != INSTALLER_SHA256:
        raise ValueError("Copied installer failed verification")
    guide = Path(__file__).with_name("START-HERE.txt")
    shutil.copyfile(guide, output / guide.name)
    (output / "SHA256SUMS.txt").write_text(
        f"{INSTALLER_SHA256}  {target.name}\n", encoding="ascii")
    metadata = {
        "purpose": "personal Windows desktop evaluation",
        "sourceRun": SOURCE_RUN,
        "sourceCommit": SOURCE_COMMIT,
        "installer": target.name,
        "bytes": INSTALLER_BYTES,
        "sha256": INSTALLER_SHA256,
        "activationRequired": False,
        "commercialRelease": False,
        "digitalSignature": "unsigned",
        "testedOnYourPC": False,
        "passedWindowsChecks": result["checks"],
    }
    (output / "verification.json").write_text(
        json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    # Read back every small deliverable and the executable header before upload.
    for file in output.iterdir():
        if not file.stat().st_size:
            raise ValueError(f"Empty deliverable: {file.name}")
    with target.open("rb") as stream:
        if stream.read(2) != b"MZ":
            raise ValueError("Installer is not a Windows executable")
    assert json.loads((output / "verification.json").read_text())["sha256"] == digest(target)
    print(json.dumps(metadata, indent=2))


if __name__ == "__main__":
    if len(sys.argv) != 5:
        raise SystemExit("Usage: prepare.py ARTIFACT_ROOT OUTPUT RUN_JSON POLICY_JSON")
    prepare(*(Path(argument) for argument in sys.argv[1:]))
