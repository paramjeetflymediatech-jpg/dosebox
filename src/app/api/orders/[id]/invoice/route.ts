export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { authenticateJWT } from '../../../../../middleware/auth';
import { Order, OrderItem, Medicine, User, Setting, Address } from '../../../../../models';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { calculatePapBenefit } from '../../../../../lib/papHelper';
import { getAllowedOrderStatusesToView, hasPermission, isStaffRole } from '../../../../../lib/rbac';
import { normalizeOrderStatus } from '../../../../../lib/orderWorkflow';

function numberToWords(num: number): string {
  if (num === 0) return 'Zero';

  const a = ['', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ', 'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ', 'Eighteen ', 'Nineteen '];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const numStr = Math.floor(num).toString();
  if (numStr.length > 9) return 'Overflow';

  const n: any = ('000000000' + numStr).substr(-9).match(/^(\d{2})(\d{2})(\d{2})(\d{1})(\d{2})$/);
  if (!n) return '';

  let str = '';
  str += (n[1] != '00') ? (a[Number(n[1])] || b[n[1][0]] + ' ' + a[n[1][1]]) + 'Lac ' : '';
  str += (n[2] != '00') ? (a[Number(n[2])] || b[n[2][0]] + ' ' + a[n[2][1]]) + 'Lakh ' : ''; // Note: Indian numbering splits at 2 for crores, lakhs, thousands

  // Actually, fixing the regex indices:
  // n[1] = crores, n[2] = lakhs, n[3] = thousands, n[4] = hundreds, n[5] = tens
  str = '';
  str += (n[1] != '00') ? (a[Number(n[1])] || b[Number(n[1][0])] + ' ' + a[Number(n[1][1])]) + 'Crore ' : '';
  str += (n[2] != '00') ? (a[Number(n[2])] || b[Number(n[2][0])] + ' ' + a[Number(n[2][1])]) + 'Lac ' : '';
  str += (n[3] != '00') ? (a[Number(n[3])] || b[Number(n[3][0])] + ' ' + a[Number(n[3][1])]) + 'Thousand ' : '';
  str += (n[4] != '0') ? (a[Number(n[4])] || b[Number(n[4][0])] + ' ' + a[Number(n[4][1])]) + 'Hundred ' : '';
  str += (n[5] != '00') ? ((str != '') ? 'and ' : '') + (a[Number(n[5])] || b[Number(n[5][0])] + ' ' + a[Number(n[5][1])]) : '';

  return str.trim();
}

export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  try {
    const params = await props.params;

    // Check if this is a public share link
    const isShared = req.nextUrl.searchParams.get('shared') === 'true';

    let userAuth: any = null;
    if (!isShared) {
      userAuth = await authenticateJWT(req);
      if (userAuth instanceof NextResponse) return userAuth;
    }

    const order: any = await Order.findByPk(params.id, {
      include: [
        { model: OrderItem, as: 'items', include: [{ model: Medicine, as: 'medicine' }] },
        { model: User, as: 'user' },
        { model: Address, as: 'shippingAddress' }
      ]
    });

    if (!order) {
      return NextResponse.json({ success: false, message: 'Order not found' }, { status: 404 });
    }

    // Owner or authorized staff check (Super Admin, Main Admin, Dispatch Team, Packaging Team, etc.)
    const isOwner = userAuth && Number(order.userId) === Number(userAuth.id);
    let staffAuthorized = false;
    if (!isShared && !isOwner && userAuth && isStaffRole(userAuth.roleName)) {
      const allowedStatuses = getAllowedOrderStatusesToView(userAuth.roleName, userAuth.permissions);
      const normStatus = normalizeOrderStatus(order.status);
      staffAuthorized =
        allowedStatuses === null ||
        allowedStatuses.includes(normStatus) ||
        hasPermission(userAuth.roleName, userAuth.permissions, 'operations.manage');
    }

    if (!isShared && !isOwner && !staffAuthorized) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 403 });
    }

    return new Promise<NextResponse>(async (resolve, reject) => {
      try {
        // Fetch Settings for Enterprise Info
        const settingsRaw = await Setting.findAll();
        const settings: any = {};
        settingsRaw.forEach((s: any) => settings[s.key] = s.value);

        const sellerName = settings.enterprise_legal_name || 'Jagbir Pharmaceuticals Private Limited.';

        let dynamicAddress = '';
        if (settings.enterprise_address || settings.enterprise_city) {
          dynamicAddress = [
            settings.enterprise_address,
            settings.enterprise_city,
            settings.enterprise_state ? `${settings.enterprise_state}-${settings.enterprise_pincode || ''}` : ''
          ].filter(Boolean).join('\n');
        }

        const sellerAddress = dynamicAddress || `B 2, Basement, Mohta Building 4, Bhikaji Cama Place, Near BCP, New Delhi, Delhi - 110066`;
        const sellerPhone = settings.enterprise_phone || '011-43550667,9718641733,9718211733';
        const sellerDL = settings.enterprise_drug_license || 'WLF20B2025DL000670/WLF21B2025DL000659';
        const sellerGST = settings.enterprise_gst || '07AAECJ0285F1ZQ';

        // Generate "Scan & Book / Improve Your Health" QR Code
        const qrUrl = 'https://margcompusoft.com/digital-health/index.html?id=0-187504-CBB415CC-0C47-4D2E-ABAB-B0774EAFBFF3';
        let qrBuffer: Buffer | null = null;
        try {
          qrBuffer = await QRCode.toBuffer(qrUrl, {
            margin: 1,
            width: 100,
            color: { dark: '#000000', light: '#ffffff' }
          });
        } catch (qrErr) {
          console.error('Failed to generate invoice QR:', qrErr);
        }

        const doc = new PDFDocument({ margin: 20, size: 'A4' });

        // Add watermark
        const watermarkPath = path.join(process.cwd(), 'mobile', 'src', 'assets', 'images', 'Media.jpg');
        try {
          doc.save();
          doc.opacity(0.1); // Light watermark
          const maxDimension = 300;
          // A4 dimensions are 595.28 x 841.89
          const x = (595.28 - maxDimension) / 2;
          const y = (841.89 - maxDimension) / 2;
          doc.image(watermarkPath, x, y, {
            fit: [maxDimension, maxDimension],
            align: 'center',
            valign: 'center'
          });
          doc.restore();
        } catch (err) {
          console.error('Failed to add watermark:', err);
        }
        const chunks: Buffer[] = [];

        doc.on('data', chunk => chunks.push(chunk));
        doc.on('end', () => {
          const pdfBuffer = Buffer.concat(chunks);
          const isInline =
            req.nextUrl.searchParams.get('inline') === '1' ||
            req.nextUrl.searchParams.get('mode') === 'print' ||
            isShared;
          const dispositionType = isInline ? 'inline' : 'attachment';
          const response = new NextResponse(pdfBuffer);
          response.headers.set('Content-Type', 'application/pdf');
          response.headers.set(
            'Content-Disposition',
            `${dispositionType}; filename=Invoice_OD-${order.id}.pdf`
          );
          resolve(response);
        });

        const startX = 20;
        const endX = 575;

        doc.lineWidth(0.5).strokeColor('#777777');

        // Outer box
        doc.rect(startX, 20, 555, 780).stroke();

        // 1. Top Header Box (Height: 120)
        doc.moveTo(205, 20).lineTo(205, 140).stroke(); // Divider 1
        doc.moveTo(400, 20).lineTo(400, 140).stroke(); // Divider 2

        // Seller Info (Left)
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#000080').text(sellerName, 28, 28, { width: 169 });
        doc.font('Helvetica').fontSize(8).fillColor('black').text(sellerAddress, { width: 169 });
        doc.fontSize(7);
        doc.text(`Phone : ${sellerPhone}`, { width: 169, lineBreak: false });
        doc.text(`D.L.No. : ${sellerDL}`, { width: 169, lineBreak: false });
        doc.text(`GSTIN : ${sellerGST}`, { width: 169, lineBreak: false });

        // Brand Header (Out of the box, above top border line)
        const logoPath = path.join(process.cwd(), 'public', 'favicon.png');
        const fallbackLogoPath = path.join(process.cwd(), 'public', 'Media.jpg');
        const brandName = 'Dosebox';
        const brandFontSize = 11;
        doc.font('Helvetica-Bold').fontSize(brandFontSize).fillColor('#000080');

        const activeLogo = fs.existsSync(logoPath) ? logoPath : (fs.existsSync(fallbackLogoPath) ? fallbackLogoPath : null);

        if (activeLogo) {
          const iconSize = 12;
          const gap = 4;
          const textWidth = doc.widthOfString(brandName);
          const totalWidth = iconSize + gap + textWidth;
          const startX = 205 + (195 - totalWidth) / 2;

          doc.image(activeLogo, startX, 5, { fit: [iconSize, iconSize], align: 'center', valign: 'center' });
          doc.text(brandName, startX + iconSize + gap, 5.5, { lineBreak: false });
        } else {
          doc.text(brandName, 205, 5.5, { width: 195, align: 'center' });
        }

        // Dynamic Payment Mode (COD vs PREPAID)
        const paymentMethodRaw = String(order.paymentMethod || '').trim().toLowerCase();
        const isCod = paymentMethodRaw.includes('cod') || paymentMethodRaw.includes('cash');
        const paymentModeText = isCod ? 'COD' : 'PREPAID';

        // Middle Header (Inside the box - Clean & Centered)
        doc.font('Helvetica-Bold').fontSize(13).fillColor('#000080').text('GST INVOICE', 205, 33, { width: 195, align: 'center' });

        // Middle Sub-grid
        doc.moveTo(205, 55).lineTo(400, 55).stroke(); // horizontal 1
        doc.moveTo(205, 95).lineTo(400, 95).stroke(); // horizontal 2
        doc.moveTo(20, 140).lineTo(575, 140).stroke(); // Bottom of Header (full width)

        doc.moveTo(252, 55).lineTo(252, 140).stroke(); // Vert 1 in middle
        doc.moveTo(345, 55).lineTo(345, 140).stroke(); // Vert 2 in middle

        doc.font('Helvetica-Bold').fontSize(7.5).fillColor('black');
        doc.text('Order Type', 207, 74);
        doc.text('Invoice No', 207, 60);
        doc.text('Invoice Date', 207, 100);
        doc.text('Due Date', 207, 112);

        // Generate invoice number: DB-YY-XXXX (e.g. DB-26-1042)
        const orderDateObj = new Date(order.createdAt || Date.now());
        const yy = String(orderDateObj.getFullYear()).slice(-2);
        const invoiceNo = `DB-${yy}-${String(order.id).padStart(4, '0')}`;
        doc.text(invoiceNo, 255, 60);
        doc.text(paymentModeText, 255, 74);

        const orderDate = orderDateObj.toLocaleDateString('en-GB');
        doc.text(orderDate, 255, 100);
        doc.text(orderDate, 255, 112);

        doc.text('Order No.', 347, 60);
        doc.text(`OD-${order.id}`, 347, 74);
        doc.text('Order Date', 347, 100);
        doc.text(orderDate, 347, 112);

        // Right Box: Party Name (Buyer)
        const userAddressObj = order.shippingAddress;
        const buyerState = userAddressObj?.state || '';
        const stateCodeMap: Record<string, string> = {
          'delhi': '07',
          'uttar pradesh': '09',
          'up': '09',
          'haryana': '06',
          'punjab': '03',
          'rajasthan': '08',
          'maharashtra': '27',
          'karnataka': '29',
          'gujarat': '24',
          'tamil nadu': '33',
          'west bengal': '19'
        };
        const stCode = stateCodeMap[buyerState.toLowerCase().trim()] || '';
        const stateDisplay = buyerState ? `State : ${stCode ? `${stCode} ${stCode}-` : ''}${buyerState.toUpperCase()}` : '';

        let formattedBuyerAddress = '';
        if (userAddressObj) {
          const parts = [
            userAddressObj.street,
            [userAddressObj.city, stateDisplay].filter(Boolean).join(' '),
            userAddressObj.zipCode ? `PIN: ${userAddressObj.zipCode}` : ''
          ].filter(Boolean);
          formattedBuyerAddress = parts.join('\n');
        } else {
          formattedBuyerAddress = order.user?.address || 'Address Not Provided';
        }

        doc.font('Helvetica').fontSize(8).fillColor('black');
        doc.text('Party Name :', 408, 28);
        doc.font('Helvetica-Bold').fontSize(9).text(order.user?.name?.toUpperCase() || 'CUSTOMER', 408, 38);
        doc.font('Helvetica').fontSize(7.5);
        doc.text(formattedBuyerAddress, 408, 50, { width: 160 });
        doc.text(`PHONE. : ${order.user?.phone || 'N/A'}`, 408, 88);
        let buyerExtraY = 100;
        if (settings.show_customer_dl_no !== 'false' && order.user?.dlNo) {
          doc.text(`D.L.No. : ${order.user.dlNo}`, 408, buyerExtraY);
          buyerExtraY += 12;
        }
        if (settings.show_customer_gstin !== 'false' && order.user?.gstin) {
          doc.text(`GSTIN : ${order.user.gstin}`, 408, buyerExtraY);
        }

        // 2. Table Headers (y = 140 to 155)
        doc.rect(20, 140, 555, 15).fillColor('#d1d5db').fill();
        doc.fillColor('black');

        const cols = [
          { name: 'S.', width: 20 },
          { name: 'Qty.', width: 30 },
          { name: 'Mfr', width: 40 },
          { name: 'Pack', width: 40 },
          { name: 'Product Name', width: 130 },
          { name: 'Batch', width: 50 },
          { name: 'Exp', width: 35 },
          { name: 'HSN', width: 40 },
          { name: 'M.R.P', width: 40 },
          { name: 'Rate', width: 40 },
          { name: 'Dis', width: 25 },
          { name: 'SGST', width: 30 },
          { name: 'Value', width: 35 }
        ];

        let currentX = startX;
        doc.font('Helvetica-Bold').fontSize(8);
        cols.forEach((col, i) => {
          doc.text(col.name, currentX + 2, 144, { width: col.width - 4, align: 'center' });
          currentX += col.width;
        });

        // Draw vertical lines separately
        currentX = startX;
        doc.lineWidth(0.5).strokeColor('#777777');
        cols.forEach((col, i) => {
          if (i > 0) {
            doc.moveTo(currentX, 140).lineTo(currentX, 600).stroke();
          }
          currentX += col.width;
        });
        doc.moveTo(20, 155).lineTo(575, 155).stroke(); // Header bottom

        // 3. Table Rows
        let y = 160;
        let totalQty = 0;
        let totalPapBonusQty = 0;
        let totalValue = 0;

        const totalMRP = Number(order.totalAmount) || 0;
        const totalDiscountSaved = Number(order.discountAmount) || 0;
        const finalAmount = Number(order.finalAmount) || 0;
        const gstAmount = Number(order.gstAmount) || 0;
        const tokensUsed = Number(order.tokensUsed || 0);

        const itemsTotalBilling = (order.items || []).reduce((sum: number, item: any) => sum + (Number(item.price) * item.quantity), 0);
        const productDiscount = Math.max(0, totalMRP - itemsTotalBilling);
        const couponDiscount = Math.max(0, totalDiscountSaved - productDiscount - tokensUsed);
        const orderLevelDiscount = Math.max(0, totalDiscountSaved - productDiscount);

        if (order.items && order.items.length > 0) {
          order.items.forEach((item: any, idx: number) => {
            const medicine = item.medicine || {};
            const qty = item.quantity;
            totalQty += qty;
            const rate = Number(item.price);
            const value = qty * rate;
            totalValue += value;
            const mrpVal = Number(medicine.price || rate);
            const rateVal = Number(item.price);

            const itemProductDiscount = Math.max(0, mrpVal - rateVal) * qty;
            const itemProportionalCouponDiscount = itemsTotalBilling > 0
              ? (orderLevelDiscount * (rateVal * qty)) / itemsTotalBilling
              : 0;
            const itemTotalDiscount = itemProductDiscount + itemProportionalCouponDiscount;
            const itemTotalMRP = mrpVal * qty;
            const discountPct = itemTotalMRP > 0
              ? Math.round((itemTotalDiscount / itemTotalMRP) * 100)
              : 0;

            const mrp = mrpVal.toFixed(2); // Dynamic MRP

            doc.font('Helvetica').fontSize(8);

            let cx = startX;
            doc.text((idx + 1).toString(), cx, y, { width: 20, align: 'center' }); cx += 20;
            doc.text(qty.toString(), cx, y, { width: 30, align: 'center' }); cx += 30;
            doc.text(medicine.manufacturer?.substring(0, 6)?.toUpperCase() || 'GEN', cx + 2, y, { width: 36 }); cx += 40;
            doc.text(medicine.packSize?.substring(0, 8)?.toUpperCase() || '1 PACK', cx + 2, y, { width: 36 }); cx += 40;
            doc.text(medicine.name?.toUpperCase() || 'ITEM', cx + 2, y, { width: 126 }); cx += 130;
            doc.text('MB' + String(order.id).padStart(4, '0'), cx + 2, y, { width: 46 }); cx += 50;
            doc.text('12/28', cx + 2, y, { width: 31 }); cx += 35;
            doc.text(medicine.hsnCode || '300490', cx + 2, y, { width: 36 }); cx += 40;
            doc.text(mrp, cx, y, { width: 36, align: 'right' }); cx += 40;
            doc.text(rate.toFixed(2), cx, y, { width: 36, align: 'right' }); cx += 40;
            doc.text(discountPct > 0 ? `${discountPct}%` : '0%', cx, y, { width: 21, align: 'right' }); cx += 25;
            doc.text('2.50%', cx, y, { width: 26, align: 'right' }); cx += 30;
            doc.text(value.toFixed(2), cx, y, { width: 31, align: 'right' });
            y += 12;

            // If item qualified for PAP, add bonus row
            const benefit = calculatePapBenefit(qty, medicine.papOffer);
            if (benefit.freeUnits > 0) {
              totalPapBonusQty += benefit.freeUnits;
              doc.font('Helvetica-Oblique').fontSize(7.5);
              let cxFree = startX;
              doc.text('*', cxFree, y, { width: 20, align: 'center' }); cxFree += 20;
              doc.text(`+${benefit.freeUnits}`, cxFree, y, { width: 30, align: 'center' }); cxFree += 30;
              doc.text(medicine.manufacturer?.substring(0, 6)?.toUpperCase() || 'PAP', cxFree + 2, y, { width: 36 }); cxFree += 40;
              doc.text(medicine.packSize?.substring(0, 8)?.toUpperCase() || 'FREE', cxFree + 2, y, { width: 36 }); cxFree += 40;
              doc.text(`[PAP BONUS] ${(medicine.name || 'ITEM').toUpperCase()} (FREE)`, cxFree + 2, y, { width: 126 }); cxFree += 130;
              doc.text('MB' + String(order.id).padStart(4, '0'), cxFree + 2, y, { width: 46 }); cxFree += 50;
              doc.text('12/28', cxFree + 2, y, { width: 31 }); cxFree += 35;
              doc.text(medicine.hsnCode || '300490', cxFree + 2, y, { width: 36 }); cxFree += 40;
              doc.text('0.00', cxFree, y, { width: 36, align: 'right' }); cxFree += 40;
              doc.text('0.00', cxFree, y, { width: 36, align: 'right' }); cxFree += 40;
              doc.text('100%', cxFree, y, { width: 21, align: 'right' }); cxFree += 25;
              doc.text('0.00%', cxFree, y, { width: 26, align: 'right' }); cxFree += 30;
              doc.text('0.00', cxFree, y, { width: 31, align: 'right' });
              y += 12;
            }
          });
        }

        // Embed "Scan & Book / Improve Your Health" QR Code in items table
        if (qrBuffer) {
          const qrY = Math.min(Math.max(y + 10, 210), 500);
          const qrX = 160;
          const qrBoxW = 55;
          const qrBoxH = 68;

          // Box border
          doc.lineWidth(0.5).strokeColor('#444444');
          doc.rect(qrX, qrY, qrBoxW, qrBoxH).stroke();

          // Header: Scan & Book
          doc.font('Helvetica-Bold').fontSize(6).fillColor('#000000');
          doc.text('Scan & Book', qrX, qrY + 3, { width: qrBoxW, align: 'center' });

          // QR Image
          const qrSize = 42;
          doc.image(qrBuffer, qrX + (qrBoxW - qrSize) / 2, qrY + 13, { width: qrSize, height: qrSize });

          // Subtitle: Improve Your Health
          doc.font('Helvetica-Bold').fontSize(5).fillColor('#000000');
          doc.text('Improve Your Health', qrX, qrY + qrBoxH - 8, { width: qrBoxW, align: 'center' });

          // Vertical text to the left: Health Checkup
          doc.save();
          doc.rotate(-90, { origin: [qrX - 2, qrY + 45] });
          doc.font('Helvetica').fontSize(5).fillColor('#555555');
          doc.text('Health Checkup', qrX - 26, qrY + 43);
          doc.restore();

          // Right side callout: Phone icon + "SCAN ME!"
          doc.font('Helvetica-Bold').fontSize(5.5).fillColor('#000000');
          doc.rect(qrX + qrBoxW + 3, qrY + 18, 22, 22).stroke();
          doc.text('SCAN', qrX + qrBoxW + 4, qrY + 22, { width: 20, align: 'center' });
          doc.text('ME!', qrX + qrBoxW + 4, qrY + 29, { width: 20, align: 'center' });
        }

        const baseTotal = totalMRP - totalDiscountSaved;
        let shippingFee = 0;
        if (Math.abs(finalAmount - (baseTotal + gstAmount)) <= 51) {
          shippingFee = Math.max(0, Math.round(finalAmount - (baseTotal + gstAmount)));
        } else {
          shippingFee = Math.max(0, Math.round(finalAmount - baseTotal));
        }

        // 4. Footer Section (y = 600)
        doc.rect(20, 600, 330, 14).fillColor('#d1d5db').fill();
        doc.fillColor('black');

        doc.moveTo(20, 600).lineTo(575, 600).stroke(); // Top of footer
        doc.moveTo(20, 720).lineTo(575, 720).stroke(); // Above Terms

        // Vertical dividers in footer
        doc.moveTo(350, 600).lineTo(350, 720).stroke();
        doc.moveTo(450, 600).lineTo(450, 720).stroke();

        // Tax Summary vertical dividers
        [85, 145, 205, 275].forEach(vx => {
          doc.moveTo(vx, 600).lineTo(vx, 672).stroke();
        });

        // Left Footer: Tax Summary
        doc.font('Helvetica-Bold').fontSize(8);
        doc.text('CLASS', 25, 604);
        doc.text('TOTAL', 92, 604);
        doc.text('SCHEME', 152, 604);
        doc.text('DISCOUNT', 212, 604);
        doc.text('SGST', 282, 604);
        doc.moveTo(20, 614).lineTo(350, 614).stroke(); // Header line

        const halfGst = (gstAmount / 2).toFixed(2);

        doc.font('Helvetica').fontSize(8);
        doc.text('GST 18.00%', 25, 617);
        doc.text('0.00', 92, 617);
        doc.text('0.00', 152, 617);
        doc.text('0.00', 212, 617);
        doc.text('0.00', 282, 617);

        doc.text('GST 12.00%', 25, 629);
        doc.text('0.00', 92, 629);
        doc.text('0.00', 152, 629);
        doc.text('0.00', 212, 629);
        doc.text('0.00', 282, 629);

        doc.text('GST 5.00%', 25, 641);
        doc.text(baseTotal.toFixed(2), 92, 641);
        doc.text('0.00', 152, 641);
        doc.text('0.00', 212, 641);
        doc.text(halfGst, 282, 641);

        doc.moveTo(20, 655).lineTo(350, 655).stroke(); // Above TOTAL
        doc.font('Helvetica-Bold');
        doc.text('TOTAL', 25, 660);
        doc.text(baseTotal.toFixed(2), 92, 660);
        doc.text('0.00', 152, 660);
        doc.text('0.00', 212, 660);
        doc.text(halfGst, 282, 660);

        doc.moveTo(20, 672).lineTo(450, 672).stroke();
        doc.font('Helvetica-Oblique').fontSize(8);
        const amountWords = numberToWords(Number(order.finalAmount || 0));
        doc.text(`Rs. ${amountWords} only`, 25, 677, { width: 420 });
        doc.text('MSG: RTGS/NEFT-A/C 926020019499401', 25, 689);
        doc.text('IFSC-UTIB0003557, AXIS BANK, BHIKAJI CAMA PLACE DL, NEW DELHI, 110066', 25, 699);

        // Middle Footer: Items & Qty
        doc.font('Helvetica').fontSize(8);
        doc.text('Total Items :-', 355, 615);
        doc.text((order.items?.length || 0).toString(), 420, 615);
        doc.text('Total Qty :-', 355, 627);
        doc.text(totalQty.toString(), 420, 627);
        if (totalPapBonusQty > 0) {
          doc.font('Helvetica-Bold').fontSize(8);
          doc.text('PAP Free :-', 355, 639);
          doc.text(`+${totalPapBonusQty} FREE`, 420, 639);
          doc.font('Helvetica');
        }

        // Right Footer: Values
        doc.font('Helvetica-Bold').fontSize(8);

        const summaryX = 455;
        const valueX = 520;
        const labelWidth = 70;
        const valWidth = 50;

        let ry = 602;

        doc.text('Total MRP', summaryX, ry);
        doc.text(totalMRP.toFixed(2), valueX, ry, { width: valWidth, align: 'right' });
        ry += 11;

        // Draw line under Total MRP
        doc.moveTo(450, ry - 2).lineTo(575, ry - 2).stroke();
        ry += 4; // Add a little extra spacing after the line

        doc.font('Helvetica').fontSize(8);
        if (productDiscount > 0) {
          doc.text('Dosebox Discount', summaryX, ry);
          doc.text(`-${productDiscount.toFixed(2)}`, valueX, ry, { width: valWidth, align: 'right' });
          ry += 11;
        }

        if (couponDiscount > 0) {
          doc.text('Promo Discount', summaryX, ry);
          doc.text(`-${couponDiscount.toFixed(2)}`, valueX, ry, { width: valWidth, align: 'right' });
          ry += 11;
        }

        doc.font('Helvetica-Bold');
        doc.text('Cart Total', summaryX, ry);
        doc.text((totalMRP - productDiscount).toFixed(2), valueX, ry, { width: valWidth, align: 'right' });
        ry += 11;

        doc.font('Helvetica');
        doc.text('GST (5%)', summaryX, ry);
        doc.text(gstAmount.toFixed(2), valueX, ry, { width: valWidth, align: 'right' });
        ry += 11;

        doc.text('Delivery Charges', summaryX, ry);
        doc.text(shippingFee > 0 ? shippingFee.toFixed(2) : 'Free', valueX, ry, { width: valWidth, align: 'right' });
        ry += 11;

        if (tokensUsed > 0) {
          doc.text('Tokens Used', summaryX, ry);
          doc.text(`-${tokensUsed.toFixed(2)}`, valueX, ry, { width: valWidth, align: 'right' });
          ry += 11;
        }

        // Grand Total Box
        doc.rect(450, 672, 125, 48).fillColor('#d1d5db').fill(); // Fill gray
        doc.fillColor('black').font('Helvetica').fontSize(10);
        doc.text('Grand Total', 450, 680, { width: 125, align: 'center' });
        doc.font('Helvetica-Bold').fontSize(12);
        doc.text(Number(order.finalAmount || 0).toFixed(2), 450, 695, { width: 125, align: 'center' });

        // Bottom T&C and Signature
        doc.font('Helvetica-Bold').fontSize(9).fillColor('black');
        doc.text('Terms & Conditions', 25, 725);
        doc.font('Helvetica').fontSize(8);
        doc.text('Goods once sold will not be taken back or exchanged.', 25, 737);
        doc.text('All disputes subject to Delhi Jurisdication only.', 25, 747);
        doc.text('Bills not paid due date will attract 1% interest.', 25, 757);

        doc.font('Helvetica-Bold').fontSize(9);
        doc.text(`FOR  ${sellerName}`, 300, 725, { width: 270, align: 'center' });
        doc.text('Authorised Signatory', 300, 760, { width: 270, align: 'center' });

        doc.moveTo(250, 720).lineTo(250, 780).stroke(); // T&C vertical divider
        doc.moveTo(20, 780).lineTo(575, 780).stroke(); // Close the bottom of the table

        // Final bottom message
        doc.font('Helvetica-Oblique').fontSize(7.5).fillColor('#333333');
        doc.text('Your Health. Your Benifits. One QR Scan for healthcare services, insurance options, and government benefits.', 20, 785, { width: 555, align: 'center' });

        doc.end();
      } catch (err) {
        console.error('PDF Generation Error:', err);
        reject(err);
      }
    });

  } catch (err: any) {
    console.error('Invoice Route Error:', err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
