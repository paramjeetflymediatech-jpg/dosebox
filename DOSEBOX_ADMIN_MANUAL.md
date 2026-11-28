# DoseBox™ — Master Administrator & Operations Manual
**Official Platform Operations & Management Guide**
*Version 2.0 • Updated November 2026*

---

## 📑 Table of Contents
1. [Platform Overview & Portals](#1-platform-overview--portals)
2. [Login Credentials & Access Control](#2-login-credentials--access-control)
3. [Medicines Catalog Management (Add, Edit, Delete, Bulk Upload)](#3-medicines-catalog-management)
4. [Categories, Brands & Suppliers Management](#4-categories-brands--suppliers-management)
5. [Order Fulfillment & Invoicing Workflow](#5-order-fulfillment--invoicing-workflow)
6. [Prescription Verification & Approval Pipeline](#6-prescription-verification--approval-pipeline)
7. [Order Cancellations, Refunds & DoseBox Tokens Policy](#7-order-cancellations-refunds--dosebox-tokens-policy)
8. [Marketing: Coupons, Banners & Health Blogs](#8-marketing-coupons-banners--health-blogs)
9. [Customer Support, AI Chatbot & Bot Simulator](#9-customer-support-ai-chatbot--bot-simulator)
10. [User Accounts & Role-Based Permissions (RBAC)](#10-user-accounts--role-based-permissions-rbac)
11. [SEO, Search Metadata & Compliance](#11-seo-search-metadata--compliance)

---

## 1. Platform Overview & Portals

DoseBox is an enterprise-grade omnichannel healthcare and online pharmacy platform consisting of:
1. **Customer Web Storefront & Account Portal:** Responsive Next.js web application for browsing medicines, uploading prescriptions, ordering with home delivery, tracking packages, and wallet management.
2. **Native Mobile App (Android & iOS):** Full-featured React Native mobile application synchronized in real time with the web platform.
3. **Admin Control Panel (`/dashboard/admin`):** Comprehensive administrative suite for product catalog, orders, stock inventory, marketing, and user management.
4. **Specialized Operations Portals:**
   - **Medico Portal (`/dashboard/pharmacist`):** Designed for certified dispensary staff and pharmacists for clinical review of prescriptions, dispensing safety, and physical packing.
   - **Leadership Portal:** Focused on executive business intelligence, daily/monthly revenue trends, transaction settlement, and customer retention metrics.

---

## 2. Login Credentials & Access Control

Access the administrative interface by navigating to `/admin/login` on your web domain:

| Portal Role | Target Users | Access URL | Default Login Email | Default Password |
| :--- | :--- | :--- | :--- | :--- |
| **Master Admin** | Store Owners & Senior Operations | `/admin/login` | `admin@dosebox.com` | *(Configured during setup)* |
| **Medico / Pharmacist** | Licensed Pharmacists & Packing Staff | `/admin/login` | `medico@dosebox.com` | `medico123` |
| **Leadership** | Directors & Financial Managers | `/admin/login` | `leadership@dosebox.com` | `leadership123` |

> 🔒 **Security Best Practice:** Upon initial login, immediately navigate to **Admin Profile** (`/dashboard/admin/users`) to change default passwords and configure your personal administrator details.

---

## 3. Medicines Catalog Management

The Medicines Catalog is the core commercial database of your online pharmacy. Admin access is located at:
👉 **Admin Dashboard → Medicines** (`/dashboard/admin/medicines`)

### 3.1. How to Add a Single New Medicine
1. Click the **"+ Add Medicine"** button at the top right of the Medicines table.
2. Fill out the comprehensive drug details form:
   - **Product Name (Required):** Commercial brand name (e.g. `AUGMENTIN 625 DUO TABLET`).
   - **Generic / Salt Name (Required):** Active chemical composition (e.g. `AMOXICILLIN 500MG + CLAVULANIC ACID 125MG`).
   - **Category & Brand (Required):** Select from dropdowns (or create new ones beforehand).
   - **MRP (₹) & Offer Price (₹):** Maximum Retail Price and your discounted selling price on DoseBox.
   - **Pack Size:** Packaging description (e.g. `10 Tablets in a strip`, `100ml Syrup`).
   - **Stock Count:** Initial physical units in warehouse (e.g. `100`).
   - **HSN Code:** 8-digit GST classification code (e.g. `30041010` for antibiotics).
   - **Prescription Required (Toggle):** Check **Yes** for Schedule H/X drugs requiring a doctor's Rx note.
   - **Storage Requirement:** Specify `Cold Chain (2°C - 8°C)` or `Room Temperature`.
   - **Patient Assistance Program (PAP):** Input special terms if applicable (e.g. `Buy 2 Get 1 Free`).
   - **Dynamic Sections:** Click **"+ Add Section"** to add structured tabs:
     - `Overview` — Clinical summary of the drug.
     - `Uses` — Conditions and illnesses treated.
     - `Side Effects` — Known reactions (e.g. nausea, dizziness).
     - `Dosage Instructions` — Safe intake guidance.
3. Click **"Save Medicine"**.
4. The medicine is saved and will appear immediately at the very top of your catalog.

---

### 3.2. How to Edit an Existing Medicine
1. In the **Medicines** table, search for the medicine by its brand name, salt name, or ID.
2. In the **Actions** column on the right, click the **Edit (Pencil)** icon.
3. Modify any attributes (price updates, revised stock, new images, or updated dosage).
4. Click **"Save Changes"**. The store and mobile app update instantaneously.

---

### 3.3. How to Change Visibility (Active / Inactive) & Status
Each row in the Medicines table features two quick status selectors:
* **Publishing Status Dropdown:**
  - `Approved` — Verified and live on the storefront and mobile app.
  - `Draft` — Hidden from public view; pending clinical or commercial review.
  - `Under Review` — Awaiting pharmacist or supplier verification.
  - `Rejected` — Flagged or discontinued item.
* **Visibility Selector:**
  - `Active (Visible)` — Searchable, browseable, and available for purchase.
  - `Inactive (Hidden)` — Temporarily pulled from public search (e.g. temporary stock-out).
* **Bulk Visibility Actions:**
  - Click **"Active All"** to enable all currently filtered medicines.
  - Click **"Inactive All"** to hide all currently filtered medicines.
  - Click **"Publish All Drafts"** to bulk-approve all newly imported draft items.

---

### 3.4. How to Delete a Medicine
* **Individual Delete:** In the **Actions** column, click the **Trash** icon. Confirm the popup prompt.
* **Bulk Delete All:** Clicking **"Delete All"** in the top action bar prompts for strict confirmation before purging all products. *(Use with extreme caution).*

---

### 3.5. How to Bulk Import Catalog via Excel or CSV
For importing hundreds or thousands of products at once from distributor spreadsheets:

1. Click **"Bulk Import (CSV / Excel)"** at the top right of the Medicines page.
2. **Download Sample Template:**
   - Click **"Excel (.xlsx)"** or **"CSV (.csv)"** inside the modal (or from the top toolbar) to obtain `dosebox_catalog_template.xlsx`.
3. **Fill the Spreadsheet:**
   *Supported distributor columns:*
   - `BRAND NAME` (Required)
   - `COMPOSITION/SALT NAME`
   - `MARKETED BY`
   - `MRP` (Numeric)
   - `DOSEBOX RATE` (Selling price, Numeric)
   - `PACK SIZE`
   - `CATEGORY`
   - `STOCK`
   - `STORAGE REQUIREMENT`
   - `PAP OFFER`
   - `HSN CODE`
   - `PRESCRIPTION REQUIRED` (`Yes` or `No`)
   - `Section: Uses`, `Section: Side Effects` (Optional dynamic tabs)
4. **Choose Publishing Mode:**
   - Select **"Publish Live Immediately"** so your imported items go live on the site and app instantly.
   - Or select **"Import as Draft"** if you want to inspect prices before going live.
5. **Upload the File:** Select your `.xlsx` or `.csv` file.
6. **Automatic Processing:**
   - Existing medicines with matching names are **updated** with new prices and stock without duplication.
   - New medicines are **created**.
   - Missing brands or categories are **auto-created and activated** on the fly.
   - Redis cache is **automatically purged**.
7. The table resets to **Newest Added First** so your newly imported batch appears directly on Row 1 of Page 1.

---

### 3.6. AI Bulk Content Generation Tool
👉 **Admin Dashboard → Generate AI Bulk** (`/dashboard/admin/generate-ai-bulk`)
* For newly imported catalog medicines lacking detailed medical descriptions, dosage advice, or FAQs:
  1. Open the **Generate AI Bulk** module.
  2. Filter by `Draft` status or select specific medications.
  3. Click **"Generate Clinical Content"**.
  4. The platform's medical AI automatically generates pharmacological summaries, indications, contraindications, and FAQs.

---

## 4. Categories, Brands & Suppliers Management

Organize your store aisles and vendor contacts:

### 4.1. Categories (`/dashboard/admin/categories`)
* **Add Category:** Click **"+ New Category"**, enter the Title (e.g. `Oncology`, `Vaccines`, `Chronic Care`), upload a representative icon/photo, and save.
* **Edit Category:** Click the edit icon to rename, update description, or change banner images.
* **Active Toggle:** Inactive categories hide the entire shelf from the homepage category grid.

### 4.2. Brands & Manufacturers (`/dashboard/admin/brands`)
* Keep track of pharmaceutical companies (e.g. `Pfizer`, `Cipla`, `Sun Pharma`, `GSK`).
* Adding brands enables customers to filter medicines by their trusted manufacturer.

### 4.3. Wholesale Suppliers (`/dashboard/admin/suppliers`)
* A private administrative directory of authorized wholesale distributors, pharma stockists, and warehouses.
* Store supplier contact emails, phone numbers, addresses, Drug License Numbers (DL No.), and GSTINs.

---

## 5. Order Fulfillment & Invoicing Workflow

👉 **Admin Dashboard → Orders** (`/dashboard/admin/orders`)

Every customer purchase follows a structured fulfillment lifecycle:

```
[Placed / Pending] ➡️ [Processing / Packed] ➡️ [Shipped / In Transit] ➡️ [Out for Delivery] ➡️ [Delivered]
                                                                        ↘️ [Cancelled]
```

### Step-by-Step Order Processing:
1. **New Order Arrival:**
   - When a customer places an order, it appears in the Orders queue with status `Placed` or `Pending`.
   - The admin dashboard shows the customer's name, delivery address, contact mobile number, payment method (`COD` or `PhonePe`), and total amount.
2. **Reviewing Prescription (If applicable):**
   - If the order contains restricted medicines (`Rx Required`), a red badge will indicate an attached prescription.
   - Click the order to view the uploaded prescription before proceeding.
3. **Packing & Dispatch:**
   - Warehouse staff verify physical stock and pack the parcel.
   - In the order details, click **"Download Invoice"** to print the formal GST Tax Invoice packing slip.
   - Update order status to **"Processing"** or **"Packed"**.
4. **Shipping & Courier Handover:**
   - Once handed to delivery personnel or third-party courier, enter the Courier Name and Tracking ID.
   - Update status to **"Shipped"**.
   - An automated SMS, in-app notification, and push notification are sent to the customer with their tracking link.
5. **Out for Delivery & Delivery Confirmation:**
   - When the delivery agent is en route, mark **"Out for Delivery"**.
   - Upon successful handover and payment collection (for COD), mark **"Delivered"**.

---

## 6. Prescription Verification & Approval Pipeline

👉 **Admin Dashboard → Prescriptions** (`/dashboard/admin/prescriptions`)

Handling prescription drugs legally is a critical regulatory responsibility:

### 6.1. The Customer Upload Flow
1. When a patient adds a prescription medicine to their cart, checkout requires uploading a photo of their doctor's prescription.
2. The platform's integrated OCR & AI scans the document to extract medicine names, dosages, and quantities.

### 6.2. Pharmacist / Medico Review
1. The uploaded file appears under **Prescriptions → Pending Review**.
2. A certified pharmacist clicks to inspect the full-resolution image:
   - Verifies the **Doctor's Name & Registration Number**.
   - Verifies the **Patient's Name & Date** (must be within valid legal duration).
   - Verifies that the medications and strengths match what was ordered.
3. **If Valid:** The pharmacist clicks **"Approve Prescription"**. The customer is notified and the order proceeds to packing.
4. **If Invalid, Expired, or Illegible:** The pharmacist clicks **"Reject"**, selecting a reason (e.g. `Doctor signature missing`, `Image blurry`, `Prescription expired`). An alert is sent to the customer to re-upload.

---

## 7. Order Cancellations, Refunds & DoseBox Tokens Policy

DoseBox enforces a strict, transparent cancellation and refund policy across web and mobile:

### 7.1. Customer-Initiated Cancellations (Strictly DoseBox Tokens)
* **Policy Rule:** All customer-initiated cancellations are refunded **exclusively as DoseBox Tokens** (instant digital wallet balance). Cash/bank refunds are not issued for customer cancellations.
* **Instant Wallet Credit:**
  - Order Value **below ₹500:** Refund of order amount + **50 Bonus Tokens**.
  - Order Value **₹500 or above:** Refund of order amount + **100 Bonus Tokens**.
  - For Cash on Delivery (COD) orders where no money was collected: The customer receives the bonus tokens as a courtesy.
* **The 2-Time Goodwill Limit:**
  - Customers are entitled to bonus tokens up to **2 times per lifetime**.
  - From the 3rd cancellation onward, the user may still cancel if the order hasn't shipped, but receives zero bonus tokens.
* **Status Gate:** Once an order is marked `Shipped`, `Out for Delivery`, or `Delivered`, the customer cannot cancel from the UI and must contact support.

### 7.2. Admin-Initiated Cancellations (Platform Fault)
* If an order is cancelled by the Admin (e.g. due to warehouse stockout, damaged batch, or rejected prescription), it is treated as a platform fault.
* The customer receives a **100% full refund to their original payment source** (PhonePe / Card / Bank Account) initiated through the gateway.

---

## 8. Marketing: Coupons, Banners & Health Blogs

### 8.1. Coupons & Promotional Codes (`/dashboard/admin/coupons`)
Drive sales by creating promotional discount codes:
* **Create Coupon:** Click **"+ New Coupon"**.
  - **Code:** e.g. `WELCOME10`, `HEALTH20`, `FLAT100`.
  - **Discount Type:** `Percentage (%)` or `Fixed Amount (₹)`.
  - **Discount Value:** e.g. `15%` or `₹100`.
  - **Minimum Order Value:** e.g. `₹500` (cart must exceed this to apply).
  - **Maximum Discount Cap:** e.g. Cap percentage discounts at `₹250`.
  - **Expiry Date & Usage Limit:** Set validity period and single or multi-use rules.
* **Deactivate / Delete:** Toggle active state or delete expired campaigns.

### 8.2. Hero Banners & Advertisements (`/dashboard/admin/banners`)
* Control the large rotating promotional sliders on the homepage of the website and mobile app.
* **Add Banner:** Upload desktop and mobile image creatives, enter a headline, and configure the target click URL (e.g. `/medicines?category=Vaccines`).
* **Reorder / Delete:** Toggle display order or delete seasonal promotions (e.g. Diwali sale).

### 8.3. Health Blogs & Articles (`/dashboard/admin/blogs`)
* Content marketing and Google SEO engine:
* Use the built-in rich text editor to publish articles on health, wellness, drug guides, and preventative care.
* Assign categories, author names, reading times, and meta tags to drive organic search traffic.

---

## 9. Doctor Consultations & Appointments

👉 **Admin Dashboard → Doctors & Appointments** (`/dashboard/admin/doctors`)

Manage telemedicine and teleconsultation services:
* **Doctor Profiles:** Add partnered physicians, their medical degrees (MBBS, MD), specialty departments (Oncology, Cardiology, General Physician), consultation fees, and profile photos.
* **Appointment Schedule (`/dashboard/admin/appointments`):** View booked tele-consultation slots, patient names, booked timings, consultation fees, and appointment status (`Scheduled`, `Completed`, `Cancelled`).

---

## 10. Customer Support, AI Chatbot & Bot Simulator

### 10.1. Support Tickets (`/dashboard/admin/support`)
* When customers submit queries through the Contact Us form, order inquiry forms, or app support, a ticket is created.
* View customer messages, order numbers, and email replies directly from the dashboard.

### 10.2. AI Chatbot & Bot Simulator (`/dashboard/admin/bot-simulator`)
* DoseBox includes an automated 24/7 AI health assistant that answers patient queries and provides instant **"Add to Cart"** links for medications.
* **Bot Simulator:** Admins can privately chat with the AI in this testing sandbox to evaluate bot answers, verify clinical responses, and test policy guidelines before deploying live updates.

---

## 11. User Accounts & Role-Based Permissions (RBAC)

👉 **Admin Dashboard → Users & Roles** (`/dashboard/admin/users`)

### 11.1. Customer Accounts
* Search user accounts by Name, Email, or Mobile Number.
* View total orders placed, wallet token balances, saved delivery addresses, and account status.
* Ban or deactivate suspicious accounts.

### 11.2. Staff Roles & Permissions (`/dashboard/admin/roles`)
DoseBox enforces strict Role-Based Access Control:
* **Role 1 (Master Admin):** Full unrestricted access to finance, catalog, user management, and server settings.
* **Role 2 (Customer):** Standard retail buyer account.
* **Role 3 (Pharmacist / Medico):** Access restricted to Clinical duties: Prescriptions, Order packaging, and Medicine inventory. Financial data and user credentials are encrypted and hidden.
* **Role 4 (Leadership / Business):** Access restricted to Revenue graphs, Sales totals, Orders, and Doctor partnerships. Catalog editing is read-only.

---

## 12. SEO, Search Metadata & Compliance

### 12.1. Global SEO & Page Meta (`/dashboard/admin/seo`)
* Customize Google search rankings without touching code:
  - Page URL path (e.g. `/medicines`, `/upload-prescription`).
  - Meta Title (shown in Google tabs).
  - Meta Description (snippet shown under search results).
  - OpenGraph Image (thumbnail shown when links are shared on WhatsApp, Facebook, or Twitter).

### 12.2. Legal & Regulatory Compliance
* **Data Deletion Requests (`/dashboard/admin/data-deletion`):** Process customer GDPR / DPDP account deletion requests legally.
* **Drug Licensing & GST:** Ensure company Drug License Numbers (Form 20B/21B) and GSTIN are displayed on all generated tax invoices.

---

## 13. Server Maintenance & Troubleshooting Reference

### 13.1. How to Perform a Full Catalog Refresh (Terminal Command)
When receiving large wholesale supplier catalogs on the server:
```bash
# 1. SSH into the server
cd /var/www/mern/dosebox

# 2. Run the bulk import script with your Excel file
npx tsx import-excel-medicines.ts /path/to/supplier_catalog.xlsx

# 3. Synchronize categories
npx tsx sync_categories.ts

# 4. Clear cache and verify database integrity
npx tsx sync_db.ts
```

### 13.2. How to Clear Redis Caches Manually
If frontend data appears stale:
```bash
# Connect to Redis CLI
redis-cli flushall
```
*(Or perform any bulk action in the Admin Panel, which automatically purges all `medicines:*` caches).*

### 13.3. How to Deploy Updates on VPS Server
```bash
cd /var/www/mern/dosebox
git pull origin main

# If package-lock error occurs, remove and build cleanly:
rm package-lock.json
npm run build

# Restart the production application daemon (PM2)
pm2 restart dosebox-monolith
```

---

*© DoseBox™ Healthcare Platform. All rights reserved. Confidential administrative documentation.*
