# Local Atlas City vector extract

`krakow-shortbread.pmtiles` is the BBBike Cracow Shortbread vector extract dated 2026-11-29. The binary is served locally by the UrbanFlow static server; PMTiles reads byte ranges from this file, so no external tile service is needed for the vector basemap.

The file is versioned with its source date, OpenStreetMap replication timestamp, coverage bbox, schema, size and SHA-256 in `manifest.json`. Attribution and ODbL notes are in `LICENSE-OSM.md`.

This is a prototype map source, not a complete or legal heritage dataset. Historic POIs are shown only as an OSM demonstration layer. Building footprints are real OSM polygons; Shortbread 1.0 does not provide surveyed building heights, so the small extrusions are explicitly illustrative.
