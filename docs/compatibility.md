# Card compatibility

| Input | Behavior |
|---|---|
| CCv1 JSON | Maps the flat Tavern fields into an editable CCv2-compatible definition. |
| CCv2 JSON and PNG | Reads the card envelope or the base64 UTF-8 JSON in the PNG chara chunk. |
| CCv3 JSON and PNG | Reads compatible fields and recognizes ccv3 metadata. V3-only assets and unknown extensions are skipped. |
| Community Janitor JSON | Maps known name, definition, initial message and example dialog aliases. Review the displayed mapping. |
| CHARX | Convert to compatible JSON with an authorized converter or use the manual editor. |

PNG import checks structure, bounds and CRCs. Export writes a newly encoded CCv2 card into a reviewed seed avatar or initials image. The PNG also mirrors the six core Tavern fields at the top level for legacy readers. System and post-history prompts are excluded from runtime and export. Lore keys are literal and bounded.

Use **Copy for Janitor** when a target UI needs manual entry. Login, publisher integration, and actual import into Janitor AI were not verified. The target formats follow the [CCv2 spec](https://github.com/malfoyslastname/character-card-spec-v2/blob/main/spec_v2.md) and [CCv3 spec](https://github.com/kwaroran/character-card-spec-v3/blob/main/SPEC_V3.md).

