# 🛰️ TeleMind — Step-by-Step User Guide
### The Next-Generation Autonomous AI Telecom Analytics Platform

Welcome to **TeleMind**! Whether you are a **Network Operations Center (NOC) Engineer**, a **Financial Analyst**, an **Executive Director**, or a **Field Technician**, this guide will walk you through every feature of TeleMind step-by-step in plain, easy-to-understand language.

---

## 📑 Table of Contents
1. [What Makes TeleMind Different?](#-what-makes-telemind-different)
2. [Step 1: Logging In & Switching Operators (Tenants)](#-step-1-logging-in--switching-operators-tenants)
3. [Step 2: Navigating the Executive Canvas (Active Workspace)](#-step-2-navigating-the-executive-canvas-active-workspace)
4. [Step 3: Visual Gallery (20+ Instant Telecom Visualizations)](#-step-3-visual-gallery-20-instant-telecom-visualizations)
5. [Step 4: Geospatial Towers & Fraud Link Analysis](#-step-4-geospatial-towers--fraud-link-analysis)
6. [Step 5: Semantic Metric Store & Instant OLAP](#-step-5-semantic-metric-store--instant-olap)
7. [Step 6: Asking Questions with the AI Copilot](#-step-6-asking-questions-with-the-ai-copilot)
8. [Step 7: Data Hub, Custom CSVs & SQL Console](#-step-7-data-hub-custom-csvs--sql-console)
9. [Step 8: Autonomous NOC & Closed-Loop Operations](#-step-8-autonomous-noc--closed-loop-operations)
10. [Quick Reference & Keyboard Shortcuts](#-quick-reference--keyboard-shortcuts)

---

## 🌟 What Makes TeleMind Different?

Traditional BI tools like **Microsoft Power BI** or **Apache Superset** are **passive**: they only show historical tables and require technical experts to write complex queries.

**TeleMind is an Autonomous Telecom AI Platform**:
- 🗣️ **Conversational Intelligence**: Ask questions in everyday language; TeleMind generates certified SQL and live interactive charts.
- 🏛️ **Certified Semantic Store**: Pre-certified telecom formulas (ARPU, Churn Rate, MOU, Tower Density) so nobody ever argues over metric definitions.
- ⚡ **Instant Columnar OLAP**: Aggregates millions of records in sub-milliseconds (< 1ms) directly in memory.
- 🚨 **Autonomous Closed-Loop NOC**: It doesn't just show problems; it performs **AI Root Cause Analysis (RCA)** and lets you dispatch **real network actions** (NOC tickets, USSD retention campaigns, QoS traffic shaping) in 1 click.

---

## 🔑 Step 1: Logging In & Switching Operators (Tenants)

### 1.1 Accessing the Application
Open your web browser (Chrome, Firefox, Edge, or Safari) and navigate to:
```text
http://localhost:4200
```
*(Or the IP address / domain where your company deployed TeleMind).*

### 1.2 Sign In
1. Enter your **Username** (e.g. `admin`).
2. Enter your **Password** (e.g. `admin`).
3. Select your **Telecom Operator / Tenant** from the dropdown:
   - **AWCC** (`tenant_1`)
   - **Roshan / Partner** (`tenant_2`)
4. Click **Sign In**.

> [!NOTE]
> **Strict Multi-Tenant Security**: TeleMind enforces strict tenant isolation. When you log in under AWCC, all database queries, custom datasets, and anomaly streams are automatically filtered to your operator. No operator can ever see another operator's data.

### 1.3 Switching Operators on the Fly
At the top-right corner of the top navigation bar, you can click **AWCC** or **Tenant 2** at any time to instantly switch workspaces.

---

## 🖥️ Step 2: Navigating the Executive Canvas (Active Workspace)

The **Canvas** is your main operational dashboard. It displays live KPI metric scorecards, interactive charts, and summary tables.

```
+---------------------------------------------------------------------------------------+
|  [Logo] TeleMind   [Canvas] [Gallery] [Maps] [Links] [Data] [Copilot] [Store] [🚨 NOC]|
+---------------------------------------------------------------------------------------+
|  Sidebar         |  Canvas Workspace (Drag & Drop, Auto-Responsive Grid)             |
|  - Dashboards    |  [KPI: Revenue]   [KPI: Active Subs]   [KPI: 4G Traffic]          |
|  - Datasets      |  +-----------------------------+ +-------------------------------+|
|  - Saved Queries |  | Daily Revenue Trajectory    | | Regional Traffic Mix (GB/MOU) ||
|                  |  +-----------------------------+ +-------------------------------+|
+---------------------------------------------------------------------------------------+
```

### 2.1 Organizing Your Widgets
- **Drag & Drop**: Click and hold the header of any card to rearrange its position on the grid.
- **Resize**: Select whether a chart takes 1/3 (4 cols), 1/2 (6 cols), 2/3 (8 cols), or full width (12 cols).
- **Remove Widget**: Click the small **✕** icon on any card to remove it from your active view.

### 2.2 Presentation & Boardroom Mode
Click the **🖥️ Presentation** button in the top-right header to hide all menus and toolbars. This expands your charts to full screen—perfect for executive boardroom projectors and NOC video walls. Press `Esc` or click **Exit** to return.

### 2.3 Saving Your Workspace
- To save your customized dashboard view, click **💾 Save Workspace** or press `Ctrl + S` (`Cmd + S` on Mac).
- Give your workspace a name (e.g., *"Morning Executive KPI Deck"*).
- It will now appear in your left sidebar under **Saved Workspaces** for 1-click access anytime.

---

## 📊 Step 3: Visual Gallery (20+ Instant Telecom Visualizations)

Need a specific chart without building it from scratch?
1. Click the **🖼️ Visual Gallery** tab in the top navigation.
2. Browse by category:
   - **Financial**: Revenue Trend Line, Daily Trajectory, Regional Ranking, Tariff Share.
   - **Network Operations**: 4G vs 5G Traffic Stacked Area, Cell Tower Congestion Heatmap, Directional Rose Polar Load.
   - **Core SLA Benchmarks**: Radial SLA Gauge Speedometer, Qualitative Bullet Bands.
   - **Subscriber Lifecycle**: Acquisition to Retention Funnel, VIP Leaderboard.
3. Hover over any chart card and click **📌 Pin to Canvas**.
4. The chart is immediately added to your active dashboard!

---

## 🗺️ Step 4: Geospatial Towers & Fraud Link Analysis

TeleMind provides specialized telecommunications visualizations that generic BI tools lack:

### 4.1 Google Maps GIS Studio
1. Click the **🗺️ Google Maps** tab in the top navigation.
2. View all regional cell towers and base stations across the country.
3. Features:
   - **Interactive Markers**: Click on any cell tower pin to view its Tower ID, Region, 4G/5G technology, and active data load.
   - **Coverage Radii**: Colored translucent circles show the signal reach and overlapping coverage.
   - **Zoom & Pan**: Easily zoom into specific provinces or city centers (e.g. Kabul, Herat, Mazar).

### 4.2 Network Link Analysis & Fraud Ring Graph
1. Click the **🕸️ Link Analysis** tab in the top navigation.
2. This graph visualizes CDR (Call Detail Record) call handoffs and subscriber connections:
   - **Nodes (Circles)**: Represent individual phone numbers (MSISDNs) or core switching nodes.
   - **Links (Arrows)**: Represent call volume and frequency between callers.
   - **Fraud Detection**: Unusually dense clusters identify SIM-box bypass fraud, spam rings, or automatedrobocalling hubs in seconds.
   - Click and drag nodes around the canvas to inspect suspect relationships.

---

## 🏛️ Step 5: Semantic Metric Store & Instant OLAP

No more disagreements over how metrics like **ARPU** or **Churn Rate** are calculated!

### 5.1 Certified Telecom Metric Catalog
1. Click the **🏛️ Semantic Store** tab in the top navigation.
2. Browse certified business metrics:
   - **ARPU (Average Revenue Per User)**: `ROUND(AVG(recharge_amount), 2)`
   - **Churn Rate**: `ROUND(100.0 * COUNT(CASE WHEN status = 'Inactive') / COUNT(*), 2)`
   - **Retention Rate**: `ROUND(100.0 * COUNT(CASE WHEN status = 'Active') / COUNT(*), 2)`
   - **Data Traffic (GB)**: `ROUND(SUM(data_mb) / 1024.0, 2)`
   - **Voice MOU (Minutes of Use)**: `SUM(voice_minutes)`
   - **Tower Density**: `COUNT(DISTINCT tower)`

### 5.2 1-Click Dimension Slicing
- Under any metric card, click one of the dimension chips:
  - **[by Region]**
  - **[by Plan]**
  - **[by Tower]**
  - **[by Status]**
- TeleMind instantly slices the metric, runs the certified SQL formula, and displays the resulting visualization on your canvas.

### 5.3 Vectorized Columnar OLAP Engine
At the bottom of the Semantic Store, TeleMind's in-memory columnar engine processes uploaded datasets in **sub-milliseconds (< 1 ms)** using vectorized CPU SIMD acceleration without waiting for a remote data warehouse.

---

## 🤖 Step 6: Asking Questions with the AI Copilot

Don't know SQL? Want an answer right now? Talk to the AI Copilot!

### 6.1 Asking a Question
1. Click the **🤖 AI Copilot** tab in the top navigation.
2. In the query box at the bottom, type your question in plain English. For example:
   - *"Show revenue trend by region"*
   - *"What is our churn rate by plan?"*
   - *"Show top 10 subscribers by recharge amount"*
   - *"Display cell tower data usage heatmap"*
3. Click **Send** (or press `Enter`).

### 6.2 Zero Hallucinations Guarantee
TeleMind's AI Copilot automatically pulls certified definitions from the Semantic Store. It will never guess formulas or fabricate column names.

### 6.3 Saving AI Results
When the AI returns a chart or table:
1. Click the **📌 Pin to Canvas** button at the top-right of the generated chart.
2. Choose your active canvas or a saved dashboard.
3. The AI-generated chart is now a permanent widget on your dashboard!

---

## 🗄️ Step 7: Data Hub, Custom CSVs & SQL Console

For analysts and engineers who prefer working directly with raw datasets and SQL:

### 7.1 Running SQL Queries
1. Click the **🗄️ Data Hub & SQL** tab.
2. Use the built-in SQL Editor to run queries against standard tables:
   - `subscriber` (MSISDN, region, plan, status, recharge_amount)
   - `revenue` (date, region, amount, category)
   - `usage` (tower, region, data_mb, voice_minutes, timestamp)
   - `telecom_kpis` (kpi_name, metric_value, target_value)
3. **Smart Autocompletion**: As you type, suggestions for SQL keywords, tables, and column names pop up automatically. Press `Tab` or `Enter` to autocomplete.
4. Click **▶ Run Query** (or press `Ctrl + Enter`).

### 7.2 Uploading Custom CSV Datasets
Want to analyze a private spreadsheet or external drive test data?
1. In the left sidebar under **Custom Datasets**, click **+ Upload CSV**.
2. Select your `.csv` file.
3. TeleMind automatically analyzes the columns, detects data types (numbers, dates, text), and creates an isolated database table for your tenant.
4. You can now query this dataset with SQL, slice it in the OLAP engine, or ask the AI questions about it!

### 7.3 Saving Queries to the Library
- Write a query you want to run repeatedly? Click **💾 Save Query**.
- Give it a title and category (e.g. *"Weekly Executive Revenue Audit"*).
- Access it anytime from the **📁 Saved Queries Library** drawer in 1 click.

---

## 🚨 Step 8: Autonomous NOC & Closed-Loop Operations

This is TeleMind's most powerful differentiator over any other BI platform in the market.

```
+-----------------------------------------------------------------------------------------+
| [Telemetry Stream] ──> [Autonomous AI Scanner] ──> [Root Cause Analysis (RCA)]          |
|                                                               ↓                         |
|                                                   [1-Click Closed-Loop Actions]         |
|                                                   ├── 🎫 Dispatch NOC Ticket            |
|                                                   ├── 📢 Launch USSD Retention Promo    |
|                                                   └── 🔀 Apply QoS Traffic Policy       |
+-----------------------------------------------------------------------------------------+
```

### 8.1 Accessing the Autonomous NOC
Click the **🚨 Autonomous NOC** tab in the top navigation bar. If there are critical incidents active, you will see a red glowing badge showing the number of open incidents.

### 8.2 Scanning Network Telemetry
- Click **Run Autonomous Scan** in the top banner.
- TeleMind immediately scans real-time streams for revenue drops, fiber cuts, churn spikes, and antenna degradations.

### 8.3 Reading the AI Root Cause Analysis (RCA)
1. On the left side, click on any anomaly (e.g., *Major Fiber Cut: Herat Western Backhaul* or *Sudden Revenue Drop: Kabul Region*).
2. The right panel displays the **🧠 Automated Root Cause Analysis (RCA)**:
   - A clear explanation of what broke and why.
   - **Corroborated Telemetry Evidence**: A list of verified bullet points (e.g., *"Sudden 96.7% drop in optical throughput"*, *"Zero ping response from Tower HRT-01 router"*).

### 8.4 Triggering Closed-Loop Actions (1 Click)
Instead of switching between 5 different telecom legacy systems, you take action right from TeleMind:

| Incident Type | 1-Click Operational Action | What Happens Behind the Scenes |
|---|---|---|
| **Fiber Severance** | Click `[🎫 Dispatch Fiber Splicing Crew]` | Generates an emergency P1 NOC ticket and dispatches Field Unit 3 with GPS arrival ETA. |
| **Churn Surge** | Click `[📢 Launch Retention Campaign]` | Broadcasts automated USSD/SMS promotion with free 50GB data coupon to at-risk subscribers. |
| **Network Congestion** | Click `[🔀 Apply Emergency QoS Policy]` | Shifts 40% bulk traffic to backup microwave links and prioritizes VoLTE emergency calls. |
| **Antenna Degradation** | Click `[🔧 Reorient Antenna Azimuth]` | Dispatches field technician with target azimuth and tilt angle parameters. |

### 8.5 Verifying the Action Audit Trail
Scroll down to the **📋 Dispatched Action History & Closed-Loop Audit Trail** table. Every action taken generates an immutable record with:
- Unique Execution ID (`EXEC-XXXXXX`)
- Action Label & Target Tower/Subscribers
- Operator Name & Timestamp
- Detailed Network Result Confirmation

---

## ⚡ Quick Reference & Keyboard Shortcuts

| Shortcut / Action | Function |
|---|---|
| `Ctrl + S` / `Cmd + S` | Save active workspace configuration |
| `Ctrl + Enter` / `Cmd + Enter` | Run SQL query in Data Hub console |
| `Esc` | Exit presentation / full-screen mode |
| Top-Right `AWCC` / `Tenant 2` | Instantly switch between operator tenants |
| Top-Right `🖥️ Presentation` | Enter boardroom full-screen presentation mode |
| Sidebar `📁 Saved Queries` | Open slide-out library of reusable SQL queries |
| Sidebar `+ Upload CSV` | Ingest external CSV dataset with automatic schema inference |

---

### Need Further Assistance?
For platform updates or questions, consult your system administrator or open an issue on the TeleMind project repository. Enjoy the speed and intelligence of **TeleMind**!
