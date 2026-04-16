# Design System: Industrial Intelligence & Strategy Cockpit

## 1. Overview & Creative North Star: "The Architectural Authority"
The design system for the Fujian Cement Price-Strategy Intelligence Project is governed by the Creative North Star: **The Architectural Authority**. 

In heavy industry management, clarity is power. We move beyond the "generic dashboard" by treating the UI as a piece of high-end editorial architecture. This system rejects the cluttered, "software-skin" look in favor of a structured, intentional environment where data is the protagonist. We utilize **Asymmetric Information Grouping** and **Tonal Depth** to guide the eye, ensuring that price-strategy intelligence feels both physically solid and digitally fluid. The layout is not a grid of boxes, but a hierarchy of insights.

---

## 2. Colors: Tonal Precision
Our palette reflects the weight of industrial operations and the precision of market intelligence.

### Core Palette
- **Primary (`#005394`):** The "Strategy Anchor." Used for main navigation and primary actions.
- **Secondary (`#24609d`):** Used for structural emphasis and interactive states.
- **Tertiary (`#005b67`):** The "Management Cyan." Dedicated to AI-driven insights and future-state projections.

### Surface Hierarchy & The "No-Line" Rule
To achieve a premium feel, **1px solid borders are prohibited for sectioning.** Hierarchy must be established through background shifts:
- **`surface` (#f8f9ff):** The base canvas.
- **`surface_container_lowest` (#ffffff):** Used for high-priority KPI cards to create a "lifted" appearance against the background.
- **`surface_container_low` (#eff4ff):** Used for secondary sidebar elements or grouped data clusters.

### The "Glass & Gradient" Rule
While we avoid "cartoonish" gradients, we use **Linear Sophistication**. Hero data points or primary CTAs should utilize a subtle 15-degree linear gradient from `primary` (#005394) to `primary_container` (#2b6cb0). For floating AI Insight cards, apply a `backdrop-blur` of 12px with a 60% opacity `surface` fill to create a "frosted intelligence" layer.

---

### 3. Typography: Editorial Data Hierarchy
We use a dual-typeface system to balance industrial stability with modern readability.

*   **Headlines & Displays (Manrope):** A geometric sans-serif that feels engineered and authoritative.
    *   `display-lg` (3.5rem): Reserved for critical price indexes.
    *   `headline-sm` (1.5rem): Used for section titles (e.g., "Regional Market Analysis").
*   **Functional & Body (Inter):** A highly legible workhorse for dense data and AI insights.
    *   `body-md` (0.875rem): Standard for data tables and "Observation" text.
    *   `label-sm` (0.6875rem): For micro-chart annotations and metadata.

**Hierarchy Rule:** Always pair a `headline-sm` (Manrope) with a `label-md` (Inter, All Caps, 50% opacity) to create a sophisticated, "Pro-Tools" aesthetic.

---

## 4. Elevation & Depth: The Layering Principle
We do not use shadows to create "pop"; we use them to create **Environmental Realism**.

- **Tonal Layering:** Instead of borders, place a `surface_container_lowest` card inside a `surface_container_low` section. The subtle contrast is enough for the eye to perceive a change in depth.
- **Ambient Shadows:** For "Observation-Judgment-Action" cards that require focus, use a shadow with `blur: 40px`, `y: 8px`, and a color of `on_surface` at **4% opacity**. It should feel like a soft glow, not a dark smudge.
- **The "Ghost Border":** If a data table requires a boundary, use the `outline_variant` token at **15% opacity**. This provides a guide without interrupting the visual flow of the data.

---

## 5. Components: Engineered for Insight

### KPI Cards with Micro-Charts
- **Structure:** `surface_container_lowest` background. No border.
- **Micro-chart:** Use `primary` for trends. If the trend is "Critical," use `error` (#ba1a1a) with a subtle 5% glow of the same color. 
- **Interaction:** On hover, the card should transition to `surface_container_high` (#dce9ff) smoothly (200ms).

### AI Insight Cards (Observation-Judgment-Action)
- **Layout:** Vertical stack with asymmetric spacing.
- **Visual Cue:** A 4px vertical accent bar on the left.
    - Observation: `secondary_fixed`
    - Judgment: `tertiary_fixed`
    - Action: `primary_fixed`
- **Rule:** Forbid divider lines. Use 24px of vertical whitespace between the "Judgment" and "Action" sections.

### Data Tables
- **Header:** `surface_container_low` background, `label-md` bold typography.
- **Row Separation:** No horizontal lines. Use alternating row colors (Zebra striping) using `surface` and `surface_container_lowest` at a very low contrast ratio.
- **Alignment:** Numbers must be tabular-lining (monospaced) for vertical comparison.

### Buttons
- **Primary:** Sharp corners (`radius-sm`: 0.125rem). Solid `primary` fill. No rounded "pill" shapes.
- **Ghost Action:** `outline` text with no background. On hover, a subtle `surface_variant` fill.

---

## 6. Do's and Don'ts

### Do
- **DO** use whitespace as a separator. If a layout feels cluttered, increase the padding, don't add a line.
- **DO** use "Management Cyan" (`tertiary`) specifically for AI or strategy-related suggestions to distinguish them from manual data.
- **DO** ensure all status colors (Normal, Attention, Critical) meet WCAG 2.1 AA contrast ratios against the background.

### Don'ts
- **DON'T** use shadows on every card. Only the top-level "Active Insight" should have an ambient shadow.
- **DON'T** use rounded corners larger than `0.25rem`. We are building a cockpit, not a consumer social app.
- **DON'T** use 100% black (#000000) for text. Always use `on_surface` (#071c32) to maintain the "Industrial Blue" tonal depth.