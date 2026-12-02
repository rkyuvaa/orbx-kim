# Konwert India Motors — Vehicle Service Module Standard Operating Procedure (SOP)

**Document Scope:** End-to-end operational guide for handling vehicle breakdowns, FIR & Job Card creation, SOP diagnosis, OEM Engineering escalation, warranty eligibility, customer estimate/consent, Head Office technical approvals, VIN-linked spare parts & dispatch, >48-hour downtime support, repairs, PDIR/release, delivery/Job Card closure, and post-service Failed-Part Return / OEM Inspection / RCA-8D / Supplier-NPD quality follow-up.

---

## 1. System Architecture & Key Operating Principles

### 1.1 Dual-Track Lifecycle (Job Card vs. Independent Quality Track)
- Every breakdown intake (`BR-...`) anchors to an ERP **Job Card** (`VSComplaint`, numbered `VC-...`).
- **Job Card Lifecycle (Stages 1–13)** governs getting the customer's vehicle diagnosed, approved, repaired, safety-checked (PDIR), commercially cleared, and physically delivered.
- **Quality & Supply Follow-Up Lifecycle (Stages 14–15)** — **Failed-Part Returns (`FPR-...`), OEM Inspections, RCA/8D Actions (`8D-...`), and Supplier/NPD/FMEA Reviews** — remains linked to the Job Card, Vehicle/VIN, and Component, **but opens and closes independently**. Closing the Job Card at customer delivery never forces open OEM escalations, part returns, 8D actions, or Supplier/NPD reviews to close.

### 1.2 Navigation Inside the ERP
In the left sidebar under **Vehicle Service**:

| Menu Item | Route | Used For |
|---|---|---|
| **Control Tower** | `/vehicle-service/control-tower` | Stage 1 intake, Stage 2 FIR handoff, global VIN/Kit/Battery/Motor search, live SLA & >48h downtime queue, KPI filters |
| **Work Orders** | `/vehicle-service/work-orders` | Opening any Job Card -> **`Breakdown & Quality Flow`** tab to run Stages 2–16 step-by-step |
| **Quality & RCA/8D** | `/vehicle-service/quality-actions` | Dedicated workspace for OEM, Supplier, Quality & NPD teams to progress returns, inspections, and 8D actions after Job Card closure |
| **Configuration** | `/vehicle-service/configuration` | Admin tab **`7. Breakdown SLAs & SOPs`** for SLA policies and P1/P2 diagnostic SOP templates |

### 1.3 Legacy Status & SMS Preservation
- The existing **Service Workflow** tab inside a Work Order (`OPEN -> ACKNOWLEDGED -> ASSIGNED -> IN_PROGRESS -> RESOLVED -> CLOSED`) and existing **OTP/SMS flows** remain untouched.
- Closing a breakdown case via **`Deliver Vehicle & Close Workflow Job Card`** closes `VSBreakdownRequest` (`workflow_stage = JOB_CARD_CLOSED`, `is_closed = true`). Existing `VSComplaint.status` continues to transition through OTP verification (`RESOLVED` + `otp_verified`) before marking the legacy complaint status `CLOSED`.
- All new SLA, stage, and customer-update alerts use in-app Notifications, Web Push, and audit logs (`VSCustomerUpdateLog` / `VSWorkflowAuditLog`).

### 1.4 Evidence Uploads Across All Stages
- Supported extensions: `.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.mp4`, `.mov`, `.webm`, `.csv`, `.xlsx`, `.txt`, `.log`, `.json`, `.doc`, `.docx`.
- Uploaded files must be non-empty; each file attaches to the stage and opens via its clickable chip.

---

## 2. Pre-Go-Live & Admin Setup (`Configuration`)

Before daily operations begin, Service / Operations Admins should complete:

1. **Master Data Prerequisites**:
   - **Dealers / Service Centers**: Configured directly under **`Vehicle Service -> Configuration -> 7. Breakdown SLAs & SOPs -> Dealers / Service Centers (Branches)`** (enter `Center Code *`, `Service Center / Dealer Name *`, `Address`, click **`Add Service Center`**).
   - **Inventory Stores, Parts & Stock**: Configured in **Inventory** (`InvStore`, `InvItem`, `InvStockBalance`) and **Suppliers** (`InvSupplier`).
   - **Vehicles, Retrofit Kits & Components**: Configured under **Vehicle Service -> Configuration** (`VSVehicle`, `VSKit`, `VSVehicleComponent` with Battery/Motor serial numbers).
   - **Users**: Service Advisors, Technicians, OEM Engineering Owners, HO Technical Approvers, Work Managers, NPD Owners, Quality Owners.

2. **SLA & Policy Settings** — Navigate to **`Vehicle Service -> Configuration -> 7. Breakdown SLAs & SOPs`**:
   - **SLA Calendar Mode**: `Calendar Hours (24x7)` or `Working Business Hours` (with **Working Hours Start / End** in `HH:MM`, default `09:00`–`18:00`).
   - **Stage SLA Targets**:
     - Center FIR Target: `30` min | Offsite FIR Target: `120` min (`2h`)
     - Diagnosis Target: `4` hrs | OEM Initial RCA: `24` hrs | Warranty Post-RCA: `2` hrs | HO Tech Approval: `24` hrs
     - Dispatch Window: `24–72` hrs | Downtime Review Trigger: `48` hrs
     - **Alternate Vehicle Days (TBD)**: Leave blank until client confirms the threshold number of days (`X`), then enter the confirmed integer.
     - Failed-Part Return: `7` days (`Calendar Days` / `Working Days`) | OEM Inspection: `7` working days | RCA/8D: `2` (Minor) / `7` (Medium) / `15` (Major) days.
   - **SLA Pause Checkboxes**:
     - `Pause SLA when Warranty Pending`
     - `Pause SLA awaiting Customer Consent`
     - `Pause SLA awaiting Parts Dispatch`
   - Click **`Save Workflow Settings`**.

3. **Create P1 / P2 Diagnostic SOP Templates**:
   - In the lower panel (**`P1 / P2 Diagnostic SOP Templates`**):
     - Enter **`SOP Code *`** (unique code per version), **`SOP Title *`**, **`Priority Scope`** (`P1`, `P2`, or `ALL`), **`Version`** (e.g., `1.0`), and **`Checklist Steps (one item per line)`**.
     - Click **`Add Diagnostic SOP`**. (Note: Duplicate `code + version` combinations are rejected with `409 Conflict`.)

---

## 3. End-to-End Flow Overview

```mermaid
flowchart TD
    S1["1. Log Breakdown Request<br/>(Starts Response & Downtime Clocks)"] --> S2["2. Create FIR & ERP Job Card<br/>(Center 30m / Offsite 2h SLA)"]
    S2 --> S3["3. SOP Diagnosis (4h SLA)<br/>Required Checks + Evidence"]
    S3 -->|"Resolved"| S12["12. PDIR & Safety Checks<br/>(Work Manager Sign-off / Interim 8D)"]
    S3 -->|"Unresolved (Same-day)"| S4["4. OEM Engineering Escalation<br/>(24h Initial RCA Target)"]
    S4 --> S5["5. Warranty Eligibility (2h post-RCA)"]
    S5 -->|"Pending"| S5P["On Hold (Owner + Due Time)"]
    S5P --> S5
    S5 -->|"Eligible (OEM Auth)"| S7["7. HO Technical Approval (24h)<br/>Child-Part / SW Update / Assembly"]
    S5 -->|"Not Eligible"| S6["6. Customer Estimate & Consent<br/>(Blocks Chargeable Repair)"]
    S6 -->|"Approved"| S7
    S7 -->|"Approved"| S8["8. Check & Reserve Parts vs VIN"]
    S8 -->|"Available"| S11["11. Complete Approved Repair<br/>(Same / Next Day Target)"]
    S8 -->|"Shortage"| S9["9. Sourcing/Prod & Dispatch<br/>(24-72h Receipt SLA)"]
    S9 --> S11
    S1 -.->|"Downtime > 48h"| S10["10. Downtime Support Review<br/>(Daily Updates + Joint 2-User Loaner)"]
    S11 --> S12
    S12 -->|"Released"| S13["13. Delivery & Close Job Card<br/>(Commercial Clearance + Cust Ack)"]
    S11 -->|"Failed Part Removed"| S14["14. Failed-Part Return (7d) & OEM Inspection (7wd)"]
    S14 --> S15["15. RCA/8D (2d/7d/15d) & Supplier/NPD/FMEA"]
    S13 -.->|"Job Card Closed; Quality Stays Independent"| S14
```

---

## 4. Roles & Ownership Matrix

| Role | Primary Stages | Key Actions & Approvals |
|---|---|---|
| **Dealer / RSA / Call Center** | Stage 1 | Logs breakdown report with vehicle/VIN, reporter, location, VOC, priority, media |
| **Service Advisor** | Stages 1, 2, 4, 6, 13, 16 | Assigns tech, converts Request -> FIR & Job Card, sends estimate, records consent, logs updates, completes delivery & closure |
| **Assigned Technician** | Stages 2, 3, 11, 12 | Completes FIR, runs diagnostic SOP & tests, chooses Resolved/Unresolved, executes approved repair, logs serial/SW changes & PDIR |
| **OEM Engineering Owner** | Stages 4, 14 | Investigates escalated unresolved issues, provides Initial RCA within 24h, conducts 7wd Failed-Part OEM Inspection |
| **Warranty Analyst / Manager** | Stage 5 | Evaluates component/BOM warranty checklist, manages `PENDING` holds, records `ELIGIBLE` / `NOT_ELIGIBLE` & OEM Auth Ref |
| **Customer** | Stages 6, 13 | Reviews itemized quote and grants consent (`APPROVED`/`REJECTED`); inspects repaired vehicle and gives signature/digital ack at delivery |
| **Head Office Technical Approver** | Stage 7 | Reviews child-part changes, firmware/SW updates, or assembly replacements (24h SLA, independent from warranty/consent) |
| **Stores / Supply Chain** | Stages 8, 9, 14 | Reserves stock against VIN, raises sourcing/production requests on shortage, logs carrier dispatch (24–72h) & dealer receipt, ships failed parts (7d) |
| **Work Manager (+ Joint Approvers)** | Stages 10, 12 | Co-approves alternate/loaner vehicle in Stage 10 (two distinct users required); performs mandatory sign-off for Stage 12 PDIR release |
| **Billing / Accounts** | Stage 13 | Confirms commercial clearance reference prior to Job Card closure |
| **Quality / NPD / Supplier Teams** | Stages 14, 15 | Drives containment/CAPA/RCA-8D closure (2d/7d/15d), FMEA updates, and repeat-failure Supplier/NPD sign-off |

---

## 5. Step-by-Step Operational Guide (Stages 1 to 16)

### Stage 1 — Receive Breakdown Report (`BR-...`)
- **UI Path:** **`Vehicle Service -> Control Tower`** -> click **`Log Breakdown Request`** (top right).
- **Dialog:** **`Stage 1: Log Breakdown Request (Starts Response Timer)`**

| Field Label | Req | Format / Values | Notes / Auto-Behavior |
|---|---|---|---|
| **Report Channel** | Yes | `Dealer`, `RSA`, `Call Center`, `QR Code` | Source of breakdown intake |
| **Priority** | Yes | `P1 (Critical Immobilized)`, `P2 (High / Functional)`, `Other` | Drives SLA urgency & diagnostic SOP filtering |
| **Assigned Service Advisor** | Rec | User dropdown | Sets advisor & owner on request |
| **Customer (CRM Account)** | Opt | CRM Customer dropdown (`applications`) | Selecting a customer links CRM record and auto-fills Customer Name, Phone, Reporter & Reg No |
| **Dealer / Service Center** | Rec | Branch dropdown | Links servicing location (`Branch`); add centers in **`Config -> 7`** if empty |
| **Registered Vehicle (Optional)** | Opt | Vehicle lookup | Selecting a registered vehicle auto-fills Customer Name/Phone, VIN, Reg No, Kit, and Battery/Motor serial numbers |
| **Retrofit Kit (Optional)** | Opt | Kit dropdown | Links `VSKit` if applicable |
| **Customer Name * / Customer Phone *** | **Yes** | Non-blank text; phone >= 5 digits | Required to submit |
| **Reported By / Reporter Phone** | Yes* | Defaults to Customer Name/Phone if left blank | Contact person who called in |
| **VIN / Chassis No, Reg No, Retrofit Kit No, Battery Serial No, Motor Serial No** | Rec | Alphanumeric IDs | Searchable later in Control Tower |
| **Odometer (km) / Battery SOC %** | Opt | `Odometer >= 0`; `0 <= SOC <= 100` | Captured as reported |
| **Breakdown Date & Time / GPS Latitude / GPS Longitude** | Yes / Opt | Datetime + optional coordinates | Breakdown timestamp and geolocation |
| **Breakdown Location *** | **Yes** | Non-blank address / landmark | Required before submission |
| **Customer Complaint / Voice of Customer (VOC) *** | **Yes** | Non-blank description | Required before submission |
| **Photos, Videos & Breakdown Evidence** | Opt | Multi-file upload | Click **`Upload File`** to attach images/videos/logs |

> **Important:** Stage 2–15 workflow tabs do **not** appear inside the Stage 1 modal. First complete Stage 1 (including **`Breakdown Location *`** and **`VOC *`**) and click **`Submit Breakdown Request`**, then click **`Create FIR & Job Card`** to open the full 16-stage **`Job Card Workflow Workspace`**.

---

### Stage 2 — Create FIR and ERP Job Card (`VC-...`)
- **UI Path (Initial Handoff):** **`Vehicle Service -> Control Tower`** -> amber queue **`Stage 1 → 2`** -> click **`Create FIR & Job Card`** on the pending `BR-...` row (or click **`Create FIR`** in the main Control Tower table).
- **Dialog:** **`Stage 2: Create FIR & ERP Job Card (BR-XXXX)`**

| Field Label | Req | Values & Validation |
|---|---|---|
| **Service Mode** | **Yes** | `Service Center (30m SLA)` or `Offsite Service (2h SLA)` |
| **Assign Technician** | Rec | User dropdown (defaults from advisor if pre-filled) |
| **Odometer (km) / Battery SOC %** | Opt | Pre-filled from Breakdown Request; editable (`>= 0`, `0–100`) |
| **Fault Codes (comma separated)** | Opt | e.g., `BMS_OVP, DTC_P102` |
| **Initial Observations *** | **Yes** | Non-blank initial inspection findings |
| **FIR Photos & Evidence** | Opt | Upload initial photos/fault screenshots (`Upload File`) |

- **Action:** Click **`Create Job Card & Complete FIR`**.
- **System Behavior & Gates:**
  - Creates the linked ERP **Job Card** (`VSComplaint`, e.g., `VC-...`) and **FIR** (`VSJobCardFIR`). *(Duplicate Job Card creation on the same Breakdown Request is blocked with `409 Conflict`.)*
  - Calculates `target_due_at` from the Breakdown `response_timer_started_at`: **`+30 minutes`** for `Service Center` or **`+2 hours`** for `Offsite Service`.
  - Automatically opens **`Job Card Workflow Workspace`**.
- **To Edit or Add Full FIR Readings (Odometer, SOC%, FIR Photos):**
  - Open sub-tab **`1–4. FIR, SOP Diagnosis & OEM`** -> card **`Stage 2: First Information Report (FIR)`** -> enter **Odometer (km)** (`>= 0`), **SOC %** (`0–100`), **FIR Photos & Evidence** -> click **`Save & Complete FIR`**.
- **SLA Alerts:** If an incomplete FIR exceeds 75% of target time or misses `30m`/`2h`, the SLA monitor triggers **`AT_RISK` / `BREACHED`** alerts to the service team.

---

### Stage 3 — Diagnose Using Approved SOP (4h SLA)
- **UI Path:** **`Job Card Workflow Workspace`** -> tab **`1–4. FIR, SOP Diagnosis & OEM`** -> card **`Stage 3: Approved Diagnostic SOP (4h Target)`**.
- *(You can also reach **`Job Card Workflow Workspace`** anytime from **Control Tower** -> **`Open Workflow`**, or **Work Orders** -> select Work Order -> tab **`Breakdown & Quality Flow`**.)*

| Field Label | Req | Purpose |
|---|---|---|
| **SOP Template (from Configuration)** | Rec | Selects active P1/P2/ALL SOP template; auto-populates SOP Code, Version, and dynamic checklist |
| **SOP Code / SOP Version / Assigned Technician** | **Yes** / Rec | Recorded from template or entered manually; technician assigned to run SOP |
| **SOP Checklist** | Gate | Tick every item marked `*` (required) |
| **Diagnostic Test Results *** | **Yes** | Measured readings (voltage, insulation resistance, fault trace) |
| **Diagnostic Observations *** | **Yes** | Technician diagnosis summary |
| **Diagnostic Evidence** | **Gate** | Upload required test logs/photos (`Upload File`) |

- **Actions & Hard Gates:**
  1. Click **`Save Diagnosis Progress`** at any point to store intermediate work without closing the stage.
  2. **Choose Final Diagnosis Outcome**:
     - Click **`Mark Resolved → Validation/PDIR`** if issue is resolved locally.
       - **Hard Gate:** The system **blocks (`409 Conflict`) marking `RESOLVED`** if any required (`*`) checklist step is unchecked or required diagnostic evidence (`evidence_urls`) is missing.
       - Once complete, routes the Job Card to **`PDIR & Safety Release` (Stage 12)**.
     - Click **`Unresolved → Escalate to OEM (24h RCA)`** if fault cannot be resolved at center/roadside.
       - Creates an **`OEM Escalation` (`OEM-XXXX`)** due the **same day (24h RCA target)** and moves workflow to Stage 4. *(If an email is entered in Stage 4 contact fields before clicking, it must be a valid email format.)*

---

### Stage 4 — OEM Engineering Escalation (24h Initial RCA)
- **UI Path:** **`1–4. FIR, SOP Diagnosis & OEM`** -> amber card **`Stage 4: OEM Engineering Escalation (OEM-XXXX)`**.
- **Visibility Rule:** An info banner remains visible on the Job Card whenever an OEM Escalation is open until its next decision / initial RCA is submitted.

| Field Label | Req | Format / Purpose |
|---|---|---|
| **OEM Engineering Owner** | Rec | Internal/OEM engineer user responsible for triage |
| **OEM Contact Name / Email** | Opt | Contact name & valid email address (validated by `EmailStr`) |
| **Escalation Status** | Opt | `Open`, `In Review`, `RCA Received`, `Closed` |
| **Preliminary Cause** | Rec | Initial root-cause hypothesis |
| **Initial RCA Summary (24h Target)** | Rec | Entering text and saving transitions `OPEN` escalations to **`RCA_RECEIVED`** and timestamps `rca_submitted_at` |
| **Next Decision Note** | Opt | Action / next gate required from OEM or Service team |
| **OEM Investigation Evidence** | Opt | Logs, scope captures, dump files |

- **Action:** Click **`Save OEM Escalation / Submit RCA`**.
- **SLA:** Target **`due_at`** is 24 hours from escalation creation. Once Preliminary Cause / Initial RCA is recorded, proceed to Stage 5.

---

### Stage 5 — Decide Warranty Eligibility (2h Post-RCA SLA)
- **UI Path:** Tab **`5–9. Warranty, Consent, HO & Parts`** -> card **`Stage 5: Warranty Eligibility (2h post-RCA SLA)`**.

| Field Label | Req | Options / Validation |
|---|---|---|
| **Warranty Decision** | **Yes** | `Warranty Eligible → OEM Auth`, `Not Eligible → Customer Estimate`, or `Pending (Hold with Owner & Due)` |
| **BOM / Kit Reference** | Opt | Auto-pre-filled from Request's `retrofit_kit_no` if present; editable |
| **OEM Warranty Auth Status** | Opt | `Not Required`, `Requested`, `Approved`, `Rejected` |
| **Affected Vehicle Component / Warranty Approver** | Opt | Select component from linked vehicle + warranty decision approver |
| **OEM Warranty Auth Ref** | Opt | OEM claim / authorization code |
| **Pending Owner *** & **Pending Due Date & Time *** | **Yes if Pending** | Shown and mandatory whenever **Decision = Pending** |
| **Warranty Reason & Checklist Flags** | Rec | Notes + checkboxes (`Service History Verified`, `Component & BOM Matched`, `No External / Water Damage`) |
| **Warranty Supporting Documents** | Opt | Warranty checklist / photos / claim PDFs |

- **Action:** Click **`Save Warranty Decision`**.
- **Routing Behavior:**
  - **`ELIGIBLE`:** Sets warranty auth tracking (`REQUESTED`/`APPROVED`) and routes workflow to **`HO Technical Approval` (Stage 7)**.
  - **`NOT_ELIGIBLE`:** Routes workflow to **`Customer Estimate & Consent` (Stage 6)** (blocks chargeable repair until consent).
  - **`PENDING`:** Puts case on hold, assigns `pending_owner` and due datetime, and pauses SLA clock if enabled in Configuration.

---

### Stage 6 — Obtain Customer Consent for Chargeable Work
- **UI Path:** Tab **`5–9. Warranty, Consent, HO & Parts`** -> card **`Stage 6: Estimate / Proforma & Customer Consent`**.

1. **Build Itemized Estimate (`EST-XXXX`)**:
   - Add Part and Labor lines: choose **Type** (`Part` / `Labor`), optionally pick **Part Link (Opt)** from Inventory (auto-fills description, sales price & tax %), or enter custom **Description**, **Qty** (`> 0`), **Rate** (`>= 0`), **Tax %** (`0–100`). Use **`Add Line`** for more rows or trash icon to remove.
   - Click **`Save Draft Estimate`** (keeps `DRAFT`) or **`Send to Customer`** (marks `SENT` and generates `consent_token`). System auto-computes `subtotal_parts`, `subtotal_labor`, `tax_amount`, and `total_amount`.
2. **Record Customer Decision**:
   - Enter **`Consent Evidence URL / Reference`** (or use **`Upload File`** below it), optional **`Customer Decision Date & Time`**, and **`Customer Consent Remarks`**.
   - Click **`Record Customer Approval`** (`APPROVED`) or **`Record Rejection`** (`REJECTED`).
   - *(Backend API also exposes `/api/v1/vehicle-service/workflow/public/estimate/{token}` and `/consent` if integrating an external customer portal.)*
- **Hard Gate:** If Warranty = **`NOT_ELIGIBLE`**, attempting to save **Stage 11 Repair Execution** before Customer Consent = **`APPROVED`** is blocked (`409 Conflict`).

---

### Stage 7 — Obtain Head Office Technical Approval (24h SLA)
- **UI Path:** Tab **`5–9. Warranty, Consent, HO & Parts`** -> card **`Stage 7: Head Office Technical Approval (Independent Gate • 24h SLA)`**.
- **Independence Rule:** HO Technical Approval is evaluated **completely separately** from Warranty Eligibility (Stage 5) and Customer Consent (Stage 6). Controlled part/software repairs require HO approval regardless of who pays.

1. **Request Approval (`HOA-XXXX`)**:
   - Select **Change Category**: `Child-Part Change`, `Software Update`, or `Assembly Replacement`.
   - Select **HO Approver** (optional/recommended), enter **Proposed Repair *** and **Technical Reason ***, upload **Supporting RCA / Evidence**.
   - Click **`Request HO Technical Approval`**. Starts the 24-hour target clock.
2. **Record Approver Decision**:
   - In the table below, enter optional **`Comments`** and click **`Approve`** or **`Reject`** on the `PENDING` `HOA-...` row.
- **Hard Gate:** In Stage 11, if **`Controlled Part / SW Change (Require HO Approval)`** is checked (or if open/unapproved HO technical approvals exist), saving Repair Execution without an **`APPROVED`** HO approval is blocked (`409 Conflict`).

---

### Stage 8 & 9 — Check, Reserve Stock Against VIN, Sourcing & Dispatch (24–72h SLA)
- **UI Path:** Tab **`5–9. Warranty, Consent, HO & Parts`** -> card **`Stage 8 & 9: Spare Parts Check, VIN Reservation, Sourcing & Dispatch (24–72h)`**.

#### Step 8: Inventory Check & VIN Reservation
- Select **`Part (Inventory Item)`** (from Inventory master), **`Service Center Store`** (or `Any Active Store`), **`Qty`** (`> 0`), and verify checkboxes **`BOM Compatible`** and **`Auto-create PR on Shortage`**.
- Fill shortage defaults if needed: **`If Shortage: Source Type`** (`Sourcing / Purchase`, `Production`, `Store Transfer`), **`Sourcing Owner`**, **`Expected Avail Date`**, and **`Shortage / Sourcing Notes`**.
- Click **`Check & Reserve Against VIN`**:
  - **If sufficient stock (`qty - reserved_qty >= qty_required`)**: Atomically increments `InvStockBalance.reserved_qty`, creates a **`RESERVED`** row linked to the vehicle's **VIN** (`vin_chassis_no`), and links an Inventory Issue (`InvIssue`).
  - **If short on stock**: Automatically creates a **`Sourcing Request` (`SRC-XXXX`)** with `owner`, `expected_available_date`, and (when checked) an `InvPurchaseRequest`. Click **`Notify Customer ETA`** on any `SRC-...` alert banner to record customer communication in the audit/update log.

#### Step 9: Part Dispatch & Dealer Receipt
- Below the divider, select **`Dispatch From`** (`Stores`, `Sourcing`, `Production`), enter **`Carrier`**, **`Tracking #`**, **`Qty Dispatched`**, optional **`Part Available At`**, **`Dispatched Date`**, **`Expected Delivery`**, **`Revised Completion ETA`**, and click **`Log Parts Dispatch`**.
- System creates **`DSP-XXXX`** with a **24–72h delivery window** (`target_min_at` – `target_max_at`) and notifies the service team.
- On the dispatch row:
  - Click **`Mark Delayed`** if transit is delayed (triggers delay alert).
  - Click **`Confirm Dealer Receipt`** when parts arrive at the service center (sets `RECEIVED`, records `qty_received` & `received_at`, and sets repair target to same/next day).

---

### Stage 10 — >48h Downtime Support Review & Joint Loaner Approval
- **UI Path:** Tab **`10–13. >48h Support, Repair, PDIR & Delivery`** -> card **`Stage 10: >48h Downtime Support Review`**.
- **Auto-Trigger:** Whenever elapsed downtime exceeds **`48 hours`**, the SLA monitor automatically flags `is_over_48h`, highlights the card red, creates a **`VSDowntimeSupportReview`** record, and emits a **`DOWNTIME_48H`** alert.
- **Note on Alternate Vehicle Rule (`TBD`):** A chip shows either `Alternate Vehicle Rule: >= X days` (if set in Configuration) or `Alternate Vehicle Rule: TBD (Client confirmation pending)`.
- **Data Entry:**
  - Tick assessed options: **`Standby Vehicle Assessed`**, **`Charger Support Assessed`**, **`Goodwill Assessed`**, **`Loaner / Alternate Vehicle Requested`**.
  - Enter **`Support Notes & Daily Update Plan`** and **`Next Customer Update Due`**.
  - Click **`Save Support Review`**.
- **Joint Loaner Approval Gate:**
  - Once `Loaner / Alternate Vehicle Requested` is checked and saved, two **distinct authorized users** must approve:
    1. First approver enters optional **`Joint Approval Note`** and clicks **`Approve Slot 1`** (`loaner_status` becomes `PENDING_JOINT`).
    2. Second **different user** logs in and clicks **`Approve Slot 2`** (`loaner_status` becomes `APPROVED`). *(The system rejects `409 Conflict` if the same user tries to approve both slots.)*

---

### Stage 11 — Complete Approved Repair Execution (Same / Next Day After Part Receipt)
- **UI Path:** Tab **`10–13. >48h Support, Repair, PDIR & Delivery`** -> card **`Stage 11: Approved Repair Execution`**.
- **Pre-Conditions Enforced Automatically:**
  - Warranty Decision must NOT be **`PENDING`** (`409 Conflict` while held on warranty hold).
  - Chargeable repair (`Warranty = NOT_ELIGIBLE`) requires Stage 6 Customer Consent **`APPROVED`** (`409 Conflict`).
  - Controlled repairs (`Controlled Part / SW Change` checked, or any open Stage 7 `VSTechnicalApproval` record on the case) require Stage 7 HO Technical Approval **`APPROVED`** (`409 Conflict`).

| Field Label | Req | Notes |
|---|---|---|
| **Repair Type * / Repair SOP Code / Repair Technician** | **Yes** / Opt | Non-blank repair type (e.g., `BMS_REPLACEMENT`), SOP code, technician |
| **Repair Outcome** | **Yes** | `In Progress`, `Completed → PDIR`, or `Blocked (Reason & Revised ETA)` |
| **Linked HO Approval (Optional)** | Opt | Associate with approved Stage 7 `HOA-...` request |
| **Old Part Serial No / New Part Serial No** | Rec | Capture replaced serial numbers on the repair record |
| **Software Version Before / After** | Opt | Required audit record whenever firmware is updated |
| **Controlled Part / SW Change (Require HO Approval)** | Flag | Check when Stage 7 HO approval must gate this repair |
| **BOM & Parts/Labor Details** | Rec | Parts/labor and BOM details |
| **Post-Repair Test Results** | Rec | Functional/load/charging measurements |
| **Repair Evidence & Photos** | Rec | Attach before/after photos, test logs |
| **If `Blocked`:** **Block Reason ***, **Block Owner ***, **Next Action ***, **Revised ETA ***, **Customer Update Note** | **Yes if Blocked** | Displayed when Outcome = `Blocked`; optional note logs customer communication automatically |

- **Action:** Click **`Save Repair Execution`**. When `Completed`, routes case to Stage 12 (`PDIR & Safety Checks`).

---

### Stage 12 — Complete PDIR, Road Test & Work Manager Sign-Off
- **UI Path:** Tab **`10–13. >48h Support, Repair, PDIR & Delivery`** -> card **`Stage 12: PDIR, Safety, Charging, Functional & Road Test`**.

| Field Label | Purpose & Validation |
|---|---|
| Checkboxes: **`PDIR Complete`**, **`Safety Check`**, **`Charging Check`**, **`Functional Check`**, **`Road Test / Roadside Alt Passed`** | All 5 checkboxes must be ticked to **`RELEASED`** |
| **Road Test Mode** | `Road Test` or `Approved Roadside Alternative` |
| **Road Test Distance (km)** | Number `>= 0` |
| **Road Test Notes / Work Manager Remarks** | Separate notes for road test verification and Work Manager sign-off |
| **Interim 8D Release Applies** | Tick if vehicle is released under interim 8D containment; then **Interim 8D Reference *** and **Interim 8D Approver *** become required |
| **PDIR & Road Test Evidence** | Upload inspection sheet, charging log, photos |

- **Actions & Hard Gate:**
  - Click **`Hold Release`** to mark `HOLD` with remarks if checks fail.
  - Click **`Work Manager Sign-off & Release`** to sign off (`work_manager_id` + timestamp) and set **`RELEASED`**.
  - **Hard Gate:** System blocks (`409 Conflict`) `RELEASED` if any of the 5 checks are incomplete, Work Manager sign-off is missing, or `Interim 8D` ref/approver is missing when flagged.

---

### Stage 13 — Deliver Vehicle & Close Workflow Job Card
- **UI Path:** Tab **`10–13. >48h Support, Repair, PDIR & Delivery`** -> card **`Stage 13: Vehicle Delivery, Commercial Clearance & Job Card Closure`**.

| Field Label | Validation / Gate |
|---|---|
| **Repair Summary Explained to Customer** | Written handover explanation |
| **Customer Delivery Comments** | Customer feedback at delivery |
| **Delivery Odometer (km) / Delivery SOC %** | `Odometer >= 0`; `0 <= SOC <= 100` |
| **Commercial Clearance Ref** | Invoice / payment / warranty voucher reference |
| **Customer Digital Signature / Name** | Signature string / base64 / full name |
| **Commercial Clearance Confirmed** checkbox | **Mandatory (`409 Conflict` if unchecked)** |
| **Customer Signature / Digital Acknowledgment Obtained** checkbox | **Mandatory (`409 Conflict` if unchecked)** |

- **Action:** Click **`Deliver Vehicle & Close Workflow Job Card`**.
- **Hard Gates & Outcome:**
  - Blocked (`409 Conflict`) unless Stage 12 PDIR = **`RELEASED`** with Work Manager sign-off, **Commercial Clearance** is confirmed, AND **Customer Acknowledgment** is obtained.
  - Updates Vehicle `last_service_date`, marks `BreakdownRequest` **`JOB_CARD_CLOSED` (`is_closed = true`)**, and locks delivery handover from post-close edits/deletes.
  - *(Legacy `VSComplaint.status` remains at its current stage unless already `RESOLVED` + `otp_verified` — use **Work Orders -> Service Workflow -> Close with OTP** separately if needed for customer OTP SMS closure.)*
  - **All linked Stage 4/14/15 OEM, Failed-Part Return, RCA/8D & Supplier/NPD items remain active and open.**

---

### Stage 14 — Failed-Part Return (`FPR-...`, 7d) & OEM Inspection (7 Working Days)
- **Can run in parallel during repair OR completely after Job Card closure!**
- **UI Path A (On Job Card):** Tab **`14–15. Returns, OEM Inspection & RCA/8D`** -> card **`Stage 14: Failed-Part Return (7d Target) & OEM Inspection (7 Working Days)`**.
- **UI Path B (Post-Closure / Quality Team):** **`Vehicle Service -> Quality & RCA/8D`** -> tab **`Failed-Part Returns & OEM Inspection`**.

1. **Create Failed-Part Return (`FPR-XXXX`)**:
   - Optionally select **`Inventory Part (Opt)`**, enter **`Failed Part Name *`**, **`Failure Remarks *`**, optional **`Component Serial No`**, **`Dealer / Branch`**, **`RMA Number`**, and **`Failed-Part Photos`**.
   - Click **`Create Failed-Part Return`**. Target **`due_date`** is set (`+7` days per Configuration).
2. **Track Shipping, OEM Receipt & 7wd Inspection**:
   - Optionally enter **`Carrier Name`** & **`Tracking No`**, then click **`Mark Shipped`** when shipped (`SHIPPED`, sets `shipped_at`).
   - Click **`Confirm OEM Receipt`** (`Mark Received` in standalone tab) -> sets **`RECEIVED`** and stamps `received_at`.
   - Select **`OEM Inspector`**, **`Cause Category`** (`MANUFACTURING`, `SUPPLIER`, `INSTALLATION`, `REPEAT_FAILURE`, `OTHER`), enter **`OEM Inspection Findings`**, upload **`Inspection Report Upload`**, then click **`Complete OEM Inspection`** -> creates/updates **`VSOEMInspection`** (7 working-day SLA measured from `received_at`) and transitions the return status to **`INSPECTED`**.
   - Click **`Close Return`** (`Close`) once inspection & disposition are complete.

---

### Stage 15 — RCA / 8D (`8D-...`) & Supplier / NPD / Quality Action
- **UI Path A (On Job Card):** Tab **`14–15. Returns, OEM Inspection & RCA/8D`** -> card **`Stage 15: RCA / 8D & Supplier / NPD / FMEA Follow-Up`**.
- **UI Path B (Post-Closure / Quality Team):** **`Vehicle Service -> Quality & RCA/8D`** -> tab **`RCA / 8D & Supplier/NPD Follow-Up`**.

1. **Create RCA / 8D Action (`8D-XXXX`)**:
   - Select **`Severity (Sets SLA)`**: `Minor (2 days)`, `Medium (1 week / 7d)`, or `Major (15 days)`.
   - Select **`Action Owner`**, **`Supplier (Optional)`**, **`Linked OEM Inspection (Opt)`**, and **`Affected Component (Opt)`**.
   - If recurring/systemic issue: tick **`Repeat Failure → Supplier/NPD Review`** and assign **`NPD Owner`** and **`Quality Owner`**.
   - Enter **`Containment Action`**, **`Root Cause`**, **`Corrective Action`**, **`Preventive Action`**, upload **`RCA / 8D Evidence & CAPA Docs`** -> click **`Create RCA / 8D Action`**.
2. **Close Review & 8D Action Independently**:
   - Enter **`FMEA Reference #`** and **`NPD / Quality Closure Notes`**, then click **`Verify FMEA & Close NPD Review`** (`Verify FMEA & Close NPD`) to mark `fmea_updated = true`, `capa_closure_verified = true`, and close the Supplier/NPD review.
   - Click **`Approve & Close 8D`** to verify corrective/preventive actions and close `8D-XXXX`.

---

### Stage 16 — Daily Customer Updates, Audit Trail & Control Tower Monitoring
- **Daily Customer Updates & SLA Alerts:** Open tab **`16. Customer Updates & Audit Log`** inside any Job Card:
  - Select **`Channel`** (`Phone Call`, `Email`, `In Person`, `Customer Portal`), enter **`Update Summary *`**, optional **`Next Update Due`**, and click **`Record Customer Update`**.
  - View and **`Acknowledge`** active SLA Alerts and inspect the chronological **Audit Trail** (who changed what and when).
- **Control Tower Monitoring (`Vehicle Service -> Control Tower`):**
  - Auto-refreshes every `15` seconds; click **`Evaluate SLAs`** anytime to run an immediate SLA & >48h check across all active breakdowns.
  - Click any KPI card to filter the live queue: **`SLA Breaches`**, **`Downtime > 48h`**, **`Repeat Complaints`**, **`Overdue RCA/8D`**, **`Open Quality Actions`**.
  - Search instantly across **VIN**, **Registration Number**, **Retrofit Kit**, **Battery Serial**, **Motor Serial**, **Customer**, or **Request #**.
  - Review **Recurring Component Failures** chips at the bottom of the Control Tower to spot systemic fleet issues.

---

## 6. Quick Start-to-Finish Runbooks by Scenario

1. **Standard Field Breakdown Resolved Locally:**
   - **Control Tower** -> `Log Breakdown Request` -> `Create FIR & Job Card` -> **`1–4`** complete SOP & evidence -> `Mark Resolved → Validation/PDIR` -> **`10–13`** Work Manager completes checks & `Work Manager Sign-off & Release` -> Customer Ack & Commercial Clearance -> `Deliver Vehicle & Close Workflow Job Card`.
2. **Unresolved Fault — Covered Under Warranty (Controlled Repair):**
   - Stages 1–2 -> **`1–4`** SOP `Unresolved → Escalate to OEM (24h RCA)` -> OEM submits Preliminary Cause / Initial RCA -> **`5–9`** Warranty = `Warranty Eligible → OEM Auth` -> HO Tech Approval = `Approved` -> `Check & Reserve Against VIN` (or Sourcing + Dispatch + `Confirm Dealer Receipt`) -> **`10–13`** `Save Repair Execution` (`Completed`) -> PDIR `Work Manager Sign-off & Release` -> `Deliver Vehicle & Close Workflow Job Card` -> **`14–15` / `Quality & RCA/8D`** Close Failed-Part Return, OEM Inspection & 8D independently.
3. **Unresolved Fault — Non-Warranty (Chargeable to Customer):**
   - Stages 1–4 -> Stage 5 = `Not Eligible → Customer Estimate` -> Stage 6 add Parts + Labor lines -> `Send to Customer` -> upload proof & `Record Customer Approval` -> Stage 7 HO Approval (if controlled part/SW) -> Stage 8/9 parts -> Stage 11 repair -> Stage 12 PDIR -> Stage 13 Delivery & Closure.
