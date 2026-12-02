export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import * as xlsx from 'xlsx';
import { authenticateJWT, authorizePermission } from '../../../../../middleware/auth';
import {
  fetchStockReplenishmentReport,
  mapStockItemToExportRow,
} from '../../../../../lib/server/stockReportQueries';

export async function GET(req: NextRequest) {
  try {
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    const permError = authorizePermission(
      userAuth,
      'orders.step.stock',
      'catalog.manage',
      'orders.view_all',
      'operations.manage'
    );
    if (permError) return permError;

    const { searchParams } = new URL(req.url);
    const preview = searchParams.get('preview') === '1' || searchParams.get('format') === 'json';
    const scope = searchParams.get('scope')?.toLowerCase() || 'restock'; // 'restock' | 'nearing_outage' | 'out_of_stock' | 'all'
    const format = searchParams.get('format')?.toLowerCase() === 'csv' ? 'csv' : 'xlsx';

    const report = await fetchStockReplenishmentReport();

    const scopedItems =
      scope === 'all'
        ? report.allItems
        : scope === 'nearing_outage'
          ? report.nearingOutageItems
          : scope === 'out_of_stock'
            ? report.outOfStockItems
            : report.actionableItems;

    if (preview) {
      return NextResponse.json(
        {
          success: true,
          data: {
            summary: report.summary,
            items: scopedItems,
            nearingOutageItems: report.nearingOutageItems,
            outOfStockItems: report.outOfStockItems,
          },
        },
        { status: 200 }
      );
    }

    const restockRows = report.actionableItems.map(mapStockItemToExportRow);
    const nearingRows = report.nearingOutageItems.map(mapStockItemToExportRow);
    const outOfStockRows = report.outOfStockItems.map(mapStockItemToExportRow);
    const allRows = report.allItems.map(mapStockItemToExportRow);

    const buildEmptyRow = (msg: string) => [
      {
        'Medicine ID': '',
        'Brand / Medicine Name': msg,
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

    const dateStamp = new Date().toISOString().split('T')[0];

    const getScopedRows = () => {
      if (scope === 'all') return allRows.length > 0 ? allRows : buildEmptyRow('No medicines found');
      if (scope === 'nearing_outage') return nearingRows.length > 0 ? nearingRows : buildEmptyRow('No stocks currently nearing outage');
      if (scope === 'out_of_stock') return outOfStockRows.length > 0 ? outOfStockRows : buildEmptyRow('No medicines currently out of stock');
      return restockRows.length > 0 ? restockRows : buildEmptyRow('All active medicines are sufficiently stocked');
    };

    if (format === 'csv') {
      const sheet = xlsx.utils.json_to_sheet(getScopedRows());
      const csvText = '\uFEFF' + xlsx.utils.sheet_to_csv(sheet);
      const filename = `dosebox_stocks_${scope}_${dateStamp}.csv`;

      return new NextResponse(csvText, {
        status: 200,
        headers: {
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Content-Type': 'text/csv; charset=utf-8',
        },
      });
    }

    const workbook = xlsx.utils.book_new();
    const appendSheet = (rows: any[], title: string) => {
      xlsx.utils.book_append_sheet(workbook, xlsx.utils.json_to_sheet(rows), title);
    };

    if (scope === 'nearing_outage') {
      appendSheet(nearingRows.length > 0 ? nearingRows : buildEmptyRow('No stocks nearing outage'), 'Nearing Outage');
      appendSheet(outOfStockRows.length > 0 ? outOfStockRows : buildEmptyRow('No out-of-stock medicines'), 'Out of Stock');
      appendSheet(allRows.length > 0 ? allRows : buildEmptyRow('No medicines found'), 'All Inventory Stock');
    } else if (scope === 'all') {
      appendSheet(allRows.length > 0 ? allRows : buildEmptyRow('No medicines found'), 'All Inventory Stock');
      appendSheet(restockRows.length > 0 ? restockRows : buildEmptyRow('All sufficiently stocked'), 'What To Stock Up');
      appendSheet(nearingRows.length > 0 ? nearingRows : buildEmptyRow('No stocks nearing outage'), 'Nearing Outage');
    } else {
      appendSheet(restockRows.length > 0 ? restockRows : buildEmptyRow('All sufficiently stocked'), 'What To Stock Up');
      appendSheet(nearingRows.length > 0 ? nearingRows : buildEmptyRow('No stocks nearing outage'), 'Nearing Outage');
      appendSheet(outOfStockRows.length > 0 ? outOfStockRows : buildEmptyRow('No out-of-stock medicines'), 'Out of Stock');
      appendSheet(allRows.length > 0 ? allRows : buildEmptyRow('No medicines found'), 'All Inventory Stock');
    }

    const buf = xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    const filename = `dosebox_stocks_${scope}_${dateStamp}.xlsx`;

    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
    });
  } catch (error: any) {
    console.error('[STOCK EXPORT ERROR]:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
