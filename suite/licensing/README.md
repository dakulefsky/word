# Office-issued offline activation

Read [DESIGN.md](DESIGN.md) first. This tool belongs on the issuing office computer, never in the client installer. The working model uses one office authority; dealers distribute signed purchase files without receiving the signing key. Production authority configuration and physical-hardware acceptance are still release gates.

Use Node.js 22 or later. Supply `SEFER_ISSUER_PASSPHRASE` through a secure environment/secret mechanism, not a command-line argument or committed file. Initialize an empty, access-controlled directory outside this repository:

```sh
node suite/licensing/issuer.cjs init /secure/suite-office
node suite/licensing/issuer.cjs dealer /secure/suite-office dealer-001
node suite/licensing/issuer.cjs purchase /secure/suite-office dealer-001 purchase.json
```

Securely back up the encrypted private key **and** redemption ledger together. Only `license-policy.json` containing public keys may be pinned into an approved production client build. The repository's default review policy has no authority configured and does not enforce activation.

Give the purchase file to the customer on USB. In Suite Home's License page, the customer consents to computer binding, chooses that purchase file and exports a request. Carry the request to the office, then run:

```sh
node suite/licensing/issuer.cjs redeem /secure/suite-office request.json response.json
```

Return the response on USB and import it on the original computer. No Suite activation operation sends these files over a network. Reissuing for the same device is allowed; a different device is refused. Do not alter a ledger to transfer or reclaim an entitlement.

If an output file cannot be written, use a new destination. A committed redemption is retriable for the same device. To recover a purchase whose output write failed, inspect inventory and export that existing purchase rather than issuing another:

```sh
node suite/licensing/issuer.cjs inventory /secure/suite-office
node suite/licensing/issuer.cjs export-purchase /secure/suite-office LICENSE-ID recovered-purchase.json
```

A stale lock, missing ledger or unreadable ledger deliberately stops issuance. Investigate and restore a verified backup with no issuer running; the tool never deletes locks automatically or silently replaces an unreadable ledger. After restoring a backup, reconcile every response issued since that backup before issuing more licenses; an older ledger cannot reveal missing redemption history. Losing the key or ledger is an operational failure, so test recovery before enabling production issuance.

Run design/client tests with `node --test suite/licensing/test/*.test.cjs`. The real Windows CIM activation test is opt-in with `SEFER_TEST_DEVICE_BINDING=1`; it uses a temporary test authority, not customer entitlements.
