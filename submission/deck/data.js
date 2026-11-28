// GENERATED from data.json by tools/sync-data.mjs. Do not edit.
window.SMP_DATA = {
  "_readme": [
    "Single source for every result-dependent figure, the team and the demo clip in the deck.",
    "Anything still 'TBD' is drawn on the slide as a dashed placeholder, so a missed field is obvious.",
    "Fill automatically: node submission/tools/fill-data.mjs   (reads artifacts/report/report.json and the runs it points to).",
    "Or edit by hand. After editing, run: node submission/tools/sync-data.mjs   (only needed when the deck is opened as a file, not through a server).",
    "Field sources are documented in submission/deck/README.md."
  ],
  "provenance": "placeholder",
  "headline_sentence": "TBD: headline sentence from the report",
  "realistic": {
    "run_id": "TBD",
    "vanish_rate_pct": "TBD",
    "clean_count": "TBD",
    "vanished": "TBD",
    "strength_db": "TBD"
  },
  "full_access": {
    "vanish_rate_pct": "TBD"
  },
  "counts": {
    "scenes": "TBD",
    "models": "TBD",
    "tests": "TBD"
  },
  "grades": {
    "white_box": "TBD",
    "transfer": "TBD",
    "speckle": "TBD",
    "other_date": "TBD",
    "checksum": "TBD"
  },
  "hook": {
    "_note": "Opening slide. With image=null a synthetic frame is drawn and tagged ILLUSTRATION. fill-data.mjs copies the real chip here and lists its detections (x, y as 0..1 of the image; status vanished|retained).",
    "image": null,
    "caption": "",
    "detections": []
  },
  "progress": [
    {
      "label": "Sentinel-1 scenes: Varna, Burgas, Bosphorus",
      "status": "TBD"
    },
    {
      "label": "Third-party detector running",
      "status": "TBD"
    },
    {
      "label": "Crafted noise: full access + realistic",
      "status": "TBD"
    },
    {
      "label": "Natural stress: speckle, another date",
      "status": "TBD"
    },
    {
      "label": "Checksum defence",
      "status": "TBD"
    },
    {
      "label": "Generated report, mapped to MITRE ATLAS",
      "status": "TBD"
    },
    {
      "label": "Product site",
      "status": "TBD"
    }
  ],
  "demo": {
    "_note": "Put the recording at deck/assets/demo.mp4 (H.264). Only the first max_seconds are played on the slide.",
    "video": "assets/demo.mp4",
    "poster": "assets/demo-poster.svg",
    "max_seconds": 20
  },
  "team": [
    {
      "name": "Name Surname",
      "role": "Technical lead",
      "line": "Example: ML and security engineering",
      "photo": "assets/team/member-1.jpg"
    },
    {
      "name": "Name Surname",
      "role": "Business lead",
      "line": "Example: go-to-market, public sector",
      "photo": "assets/team/member-2.jpg"
    },
    {
      "name": "Name Surname",
      "role": "EO / domain lead",
      "line": "Example: remote sensing, SAR",
      "photo": "assets/team/member-3.jpg"
    }
  ]
};
