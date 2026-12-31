# E2E Test Infra: amni-browser

## Test Philosophy
- Opaque-box, requirement-driven. No dependency on implementation design.
- Methodology: Category-Partition + Boundary Value Analysis (BVA) + Pairwise Combinatorial + Real-World Workload Testing.

## Feature Inventory & Test Coverage Goals
| # | Feature | Source (Requirement) | Tier 1 (Coverage) | Tier 2 (Boundary) | Tier 3 (Cross-Feature) | Tier 4 (Scenario) |
|---|---------|----------------------|:-----------------:|:-----------------:|:---------------------:|:-----------------:|
| 1 | R1.1 Dynamic Viewport Height | ORIGINAL_REQUEST §R1.1 | 5 | 5 | Yes | Yes |
| 2 | R1.2 New Tab Page & Home Button | ORIGINAL_REQUEST §R1.2 | 5 | 5 | Yes | Yes |
| 3 | R1.3 Shorthand `min://` Links | ORIGINAL_REQUEST §R1.3 | 5 | 5 | Yes | Yes |
| 4 | R1.4 Session Restore Persistence | ORIGINAL_REQUEST §R1.4 | 5 | 5 | Yes | Yes |
| 5 | R1.5 SPA Navigation Blocking & IPC | ORIGINAL_REQUEST §R1.5 | 5 | 5 | Yes | Yes |
| 6 | R2.1 `darkMode` Enum Sync | ORIGINAL_REQUEST §R2.1 | 5 | 5 | Yes | Yes |
| 7 | R2.2 Blocked Theme & Layout Mode | ORIGINAL_REQUEST §R2.2 | 5 | 5 | Yes | Yes |
| 8 | R2.3 Lock Icon & Allow Domain Action | ORIGINAL_REQUEST §R2.3 | 5 | 5 | Yes | Yes |
| 9 | R2.4 Domain Sanitization & Settings Sync | ORIGINAL_REQUEST §R2.4 | 5 | 5 | Yes | Yes |
| 10 | R2.5 Two-Tier Overlaps & Tab Colour | ORIGINAL_REQUEST §R2.5 | 5 | 5 | Yes | Yes |
| 11 | R3.1 Islamic Mode Across Surfaces | ORIGINAL_REQUEST §R3.1 | 5 | 5 | Yes | Yes |
| 12 | R3.2 DOM Shield Popover | ORIGINAL_REQUEST §R3.2 | 5 | 5 | Yes | Yes |
| 13 | R3.3 "Min" to "Amni Browser" Rebranding | ORIGINAL_REQUEST §R3.3 | 5 | 5 | Yes | Yes |
| 14 | R4.1 Touch Ergonomics (>= 40px) | ORIGINAL_REQUEST §R4.1 | 5 | 5 | Yes | Yes |
| 15 | R4.2 Responsive Breakpoint (<= 640px) | ORIGINAL_REQUEST §R4.2 | 5 | 5 | Yes | Yes |
| 16 | R4.3 `amniBlockerCore` Module | ORIGINAL_REQUEST §R4.3 | 5 | 5 | Yes | Yes |
| 17 | R5.1 Build Verification | ORIGINAL_REQUEST §R5.1 | 5 | 5 | Yes | Yes |
| 18 | R5.2 Automated Tests | ORIGINAL_REQUEST §R5.2 | 5 | 5 | Yes | Yes |
| 19 | R5.3 Strict Zero-Emoji Audit | ORIGINAL_REQUEST §R5.3 | 5 | 5 | Yes | Yes |

## Test Architecture
- Test runner: `node scripts/testVerification.js`
- Build runner: `npm run build`
- Style check: `npm run test` (Standard JS)
- Test files location: `scripts/testVerification.js`

## Real-World Application Scenarios (Tier 4)
| # | Scenario | Features Exercised | Complexity |
|---|----------|--------------------|------------|
| 1 | First-run onboarding to active browsing without session wipe | R1.2, R1.4, R2.1, R3.1 | High |
| 2 | Browsing to blocked adult/gambling site, inspecting shield UI, and adding allow bypass | R1.5, R2.2, R2.3, R2.4, R3.2, R4.3 | High |
| 3 | Switching themes between Standard, Minimalist, and Islamic in light and dark modes | R1.1, R2.1, R2.2, R2.5, R3.1 | High |
| 4 | Narrow viewport split-screen / mobile docking below 640px with touch hit targets | R1.1, R4.1, R4.2 | Medium |
| 5 | Complete production build and zero-emoji compliance verification | R5.1, R5.2, R5.3 | Medium |

