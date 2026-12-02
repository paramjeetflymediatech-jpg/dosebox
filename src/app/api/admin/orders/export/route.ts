export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import * as xlsx from 'xlsx';
import { authenticateJWT } from '../../../../../middleware/auth';
import { isStaffRole } from '../../../../../lib/rbac';
import { buildOrderReportRow } from '../../../../../lib/orderReports';
import { fetchScopedOrdersForReport } from '../../../../../lib/server/orderReportQueries';
import {
  fetchStockReplenishmentReport,
  mapStockItemToExportRow,
} from '../../../../../lib/server/stockReportQueries';

function safeFileSegment(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'all';
}

export async function GET(req: NextRequest) {
  try {
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    if (!isStaffRole(userAuth.roleName)) {
      return NextResponse.json(
        { success: false, message: 'Access denied. Staff role required to export reports.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const format = searchParams.get('format')?.toLowerCase() === 'csv' ? 'csv' : 'xlsx';
    const reportType = searchParams.get('reportType')?.toLowerCase() || 'orders';
    const department = searchParams.get('department');
    const status = searchParams.get('status');

    const result = await fetchScopedOrdersForReport({
      roleName: userAuth.roleName,
      permissions: userAuth.permissions,
      department,
      status,
      startDate: searchParams.get('startDate'),
      endDate: searchParams.get('endDate'),
      paymentStatus: searchParams.get('paymentStatus'),
      search: searchParams.get('search'),
    });

    if (!result.allowed) {
      return NextResponse.json({ success: false, message: result.reason }, { status: 403 });
    }

    const orderRows = result.orders.map(buildOrderReportRow);
    const emptyOrderTemplate = [
      {
        'Order ID': '',
        'Order Date': '',
        'Order Status': '',
        'Department': '',
        'Customer Name': '',
        'Customer Phone': '',
        'Customer Email': '',
        'Items': '',
        'Total Units': '',
        'Payment Method': '',
        'Payment Status': '',
        'Subtotal (INR)': '',
        'Discount (INR)': '',
        'GST (INR)': '',
        'Final Amount (INR)': '',
        'Stock Replenishment': '',
        'Prescription Status': '',
        'Latest Remarks': '',
        'Courier Name': '',
        'Tracking AWB': '',
        'City': '',
        'State': '',
        'Pincode': '',
        'Delivery Address': '',
      },
    ];

    const statusRows = result.summary.byStatus.map((s) => ({
      'Order Status': s.status,
      'Department': s.department,
      'Orders Count': s.count,
      'Paid Orders': s.paidCount,
      'Total Value (INR)': Number(s.totalAmount.toFixed(2)),
    }));

    const deptRows = result.summary.byDepartment.map((d) => ({
      'Department': d.label,
      'Workflow Stages Covered': d.statuses.join(', '),
      'Orders Count': d.count,
      'Total Value (INR)': Number(d.totalAmount.toFixed(2)),
    }));

    const scopePart =
      status && status !== 'all'
        ? safeFileSegment(status)
        : department && department !== 'all'
          ? safeFileSegment(department)
          : safeFileSegment(userAuth.roleName || 'orders');
    const dateStamp = new Date().toISOString().split('T')[0];

    const isStockScope =
      reportType === 'stock_replenishment' ||
      String(department || '').toLowerCase() === 'stock_replenishment' ||
      String(status || '').toLowerCase() === 'stock replenishment' ||
      String(userAuth.roleName || '').toLowerCase() === 'stockist';

    let stockUpRows: any[] = [];
    if (isStockScope || format === 'xlsx') {
      try {
        const stockReport = await fetchStockReplenishmentReport();
        stockUpRows = stockReport.actionableItems.map(mapStockItemToExportRow);
      } catch (e) {
        stockUpRows = [];
      }
    }

    const emptyStockFallback = [
      {
        'Medicine ID': '',
        'Brand / Medicine Name': 'All active medicines are sufficiently stocked',
        'Generic / Salt': '',
        'Manufacturer': '',
        'Category': '',
        'Pack Size': '',
        'Stock Status': 'HEALTHY',
        'Current Stock': 0,
        'Min Threshold': 0,
        'Open Order Demand (Units)': 0,
        'Qty to Stock Up (Order Qty)': 0,
        'Blocked / Open Orders': 'None',
        'Warehouse Location': '',
        'Supplier Name': '',
        'Supplier Email': '',
        'Supplier Phone': '',
      },
    ];

    if (format === 'csv') {
      const targetRows =
        isStockScope
          ? (stockUpRows.length > 0 ? stockUpRows : emptyStockFallback)
          : reportType === 'summary_department'
            ? deptRows
            : reportType === 'summary_status'
              ? statusRows
              : orderRows.length > 0
                ? orderRows
                : emptyOrderTemplate;

      const sheet = xlsx.utils.json_to_sheet(targetRows);
      const csvText = '\uFEFF' + xlsx.utils.sheet_to_csv(sheet);
      const filename = isStockScope
        ? `dosebox_what_to_stock_up_${dateStamp}.csv`
        : `dosebox_${scopePart}_report_${dateStamp}.csv`;

      return new NextResponse(csvText, {
        status: 200,
        headers: {
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Content-Type': 'text/csv; charset=utf-8',
        },
      });
    }

    const workbook = xlsx.utils.book_new();
    const stockUpSheet = xlsx.utils.json_to_sheet(
      stockUpRows.length > 0 ? stockUpRows : emptyStockFallback
    );

    if (isStockScope) {
      xlsx.utils.book_append_sheet(workbook, stockUpSheet, 'What To Stock Up');
    }

    const ordersSheet = xlsx.utils.json_to_sheet(
      orderRows.length > 0 ? orderRows : emptyOrderTemplate
    );
    xlsx.utils.book_append_sheet(workbook, ordersSheet, 'Orders Detail');

    if (!isStockScope) {
      xlsx.utils.book_append_sheet(workbook, stockUpSheet, 'What To Stock Up');
    }

    const statusSheet = xlsx.utils.json_to_sheet(
      statusRows.length > 0 ? statusRows : [{ 'Order Status': 'No matching orders', 'Department': '', 'Orders Count': 0, 'Paid Orders': 0, 'Total Value (INR)': 0 }]
    );
    xlsx.utils.book_append_sheet(workbook, statusSheet, 'By Status');

    const deptSheet = xlsx.utils.json_to_sheet(
      deptRows.length > 0 ? deptRows : [{ 'Department': 'No departments', 'Workflow Stages Covered': '', 'Orders Count': 0, 'Total Value (INR)': 0 }]
    );
    xlsx.utils.book_append_sheet(workbook, deptSheet, 'By Department');

    const buf = xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    const filename = isStockScope
      ? `dosebox_stock_replenishment_${dateStamp}.xlsx`
      : `dosebox_${scopePart}_report_${dateStamp}.xlsx`;

    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
    });
  } catch (error: any) {
    console.error('[ORDER EXPORT ERROR]:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
