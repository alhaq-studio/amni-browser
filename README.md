# Amni Browser

**Amni Browser** is a minimalist, privacy-focused desktop web browser maintained by **Al-Haq Studio** as part of the **Amni Ecosystem**. It is an Apache-2.0 derivative of [Min Browser](https://github.com/minbrowser/min), tailored for distraction-free, local-first browsing.

---

## Core Focus

- **Minimal Interface:** Uncluttered browsing workspace built on Electron to reduce visual distractions.
- **Built-In Content & Tracker Protection:** Local blocking of trackers, intrusive scripts, and unwanted web clutter.
- **Task-Based Tab Grouping:** Organise tabs into focused tasks and reader view for deep reading.
- **Local-First Privacy:** Designed to keep browsing data on your device with zero telemetry.

---

## Upstream Attribution

Amni Browser is a fork of **[Min Browser](https://github.com/minbrowser/min)**, originally created by PalmerAL and contributors, licensed under the **Apache License 2.0**.

See [LICENSE.txt](LICENSE.txt) for the full Apache-2.0 license text and [NOTICE](NOTICE) for required Apache-2.0 Section 4(b)/(d) attribution notices.

---

## Local Development

### Prerequisites
- **Node.js** v20 or later and `npm`.

### Build & Run
```bash
npm install
npm run start
```

### Packaging
Use the repository packaging scripts in `package.json` (`npm run buildWindows`, `npm run buildDebian`, `npm run buildAppImage`, `npm run buildMacIntel`, `npm run buildMacArm`) to build platform installers locally.

---

## Support & Contact

- **Website:** https://alhaq.uk
- **Support:** `support@alhaq.uk`

---

## License

Licensed under the **Apache License, Version 2.0**. See [LICENSE.txt](LICENSE.txt) and [NOTICE](NOTICE).
