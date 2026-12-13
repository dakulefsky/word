# Offline activation design and validation boundary

Commercial scope confirmed by the user: license the Suite's own code/services; preserve the existing component licenses, independent use, data, engines and updaters. No activation check may lock Ktav documents, PDF/OCR or ShiurPlayer playback. The candidate installer and those apps remain usable independently.

## Working issuer model

Default pending the separate issuer preference: one office holds the signing key and redemption ledger. Dealers are registered by the office and receive signed purchase files for USB delivery. The end user exports a request on the purchased computer, carries it to the dealer/office, and imports the response. No customer cloud account, background request, synchronization or online check is required. A delegated dealer signing key is not assumed or embedded.

1. Office registers dealer and issues a high-entropy, signed purchase file with license ID and edition.
2. Customer explicitly accepts the disclosed local device-binding operation, selects that purchase file and exports a request.
3. Office verifies the purchase signature, dealer/stock record and request. A locked local redemption ledger binds the purchase to exactly one device digest. Repeat issuance for that same digest is allowed; a different digest is rejected. This supports reinstall on the same hardware without allowing computer replacement or transfer.
4. The signed response covers only the Suite edition, is perpetual, includes bug fixes and excludes feature-edition upgrades. It contains no expiry or periodic revalidation requirement.
5. Suite verifies the response with build-pinned public keys and recomputes this computer's digest. Merely copying the response or local settings to another computer does not satisfy that check.

## Device identity and privacy

After explicit consent, read the Windows SMBIOS product UUID and, if meaningful, baseboard serial through read-only Windows CIM. Normalize and hash them with a versioned Suite-specific domain. Raw identifiers stay in process memory and are never written to requests, logs or licenses. Do not use personal documents, account IDs, network interfaces, MAC addresses or a Windows-installation GUID. An OS reinstall on the same hardware therefore does not intentionally change the binding. Blank, generic and zero/all-F UUIDs are unsupported rather than silently falling back to a random or transferable file.

Motherboard identity changes count as a different computer under the selected no-replacement/no-transfer policy. Ordinary BIOS/firmware behavior still needs supported-device field testing. Software-only offline checks do not defeat a determined administrator patching the program or spoofed/cloned virtual hardware; do not market them as tamper-proof hardware attestation.

## Cryptographic and transaction rules

Use Node's standard Ed25519 implementation with distinct domain prefixes for purchase and license records, a key-ID allowlist pinned by the build, canonical JSON bytes, strict schemas and bounded input sizes. Never accept a verification key supplied by the imported file itself. The office private key is encrypted at rest with a passphrase, never bundled with any client, installer or source artifact. Candidate payload signing is separate from activation signing.

Serialize issuance using an exclusive lock; never auto-delete a stale lock or recreate an unreadable ledger. Commit the device binding atomically before returning a license. A failure writing the response after commit can be retried for the same device. Do not silently reclaim or rebind a purchase. Preserve existing ledger records and fail closed on corruption or concurrent issuance.

Suite-only enforcement must remain disabled in review candidates without configured production verification keys. That is an explicit candidate state, not a successful activation. Enabling production enforcement requires the approved issuer configuration and recorded design tests. Existing component rights and independent app startup remain outside that enforcement.

## Design validation cases

- Standard Ed25519 vector verifies; wrong key/signature/purpose/edition/schema fails.
- Altered purchase/request/response does not create a valid license.
- First redemption binds one purchase; another device is refused; same-device retries are idempotent.
- Concurrent redemption, disk-write failure and a corrupt ledger never report successful activation or overwrite earlier data.
- Copied license fails on another digest; there is no date-based expiry.
- Request/license JSON contains only the device digest, never the original UUID/serial.
- No activation operation makes a network request; normal app startup remains independent of Suite activation.

Production key custody, issuer choice, release signing, and physical-device testing are explicit release gates. A source test pass is not proof that those deployment decisions have been completed.
