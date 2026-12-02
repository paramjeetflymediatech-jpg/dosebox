import { Op } from 'sequelize';
import { Medicine, Category, Inventory, Supplier, Order, OrderItem } from '../../models';
import { ensureOrderWorkflowColumns } from '../orderWorkflowSchema';
import { normalizeOrderStatus } from '../orderWorkflow';

export interface StockReplenishmentItem {
  medicineId: number;
  name: string;
  genericName: string;
  manufacturer: string;
  category: string;
  packSize: string;
  currentStock: number;
  minThreshold: number;
  pendingOrderUnits: number;
  blockedOrdersCount: number;
  linkedOrderIds: string[];
  recommendedOrderQty: number;
  stockStatus: 'CRITICAL - ORDER BLOCKED' | 'OUT OF STOCK' | 'NEARING OUTAGE' | 'HEALTHY';
  warehouseLocation: string;
  supplierName: string;
  supplierEmail: string;
  supplierPhone: string;
  needsRestock: boolean;
}

const ACTIVE_PRE_PACK_STATUSES = new Set([
  'Order Pending',
  'Order Confirmed',
  'Prescription Review',
  'Stock Replenishment',
  'Packaging Pending',
]);

/**
 * Aggregates real inventory stock levels, low-stock thresholds, supplier contacts,
 * and active/blocked order demand so Stockists & Admins see exactly WHAT to stock up
 * and which stocks are nearing outage.
 */
export async function fetchStockReplenishmentReport(): Promise<{
  actionableItems: StockReplenishmentItem[];
  nearingOutageItems: StockReplenishmentItem[];
  outOfStockItems: StockReplenishmentItem[];
  allItems: StockReplenishmentItem[];
  summary: {
    totalMedicines: number;
    outOfStockCount: number;
    nearingOutageCount: number;
    lowStockCount: number;
    blockedOrderItemsCount: number;
    totalRecommendedUnits: number;
  };
}> {
  await ensureOrderWorkflowColumns();

  const [medicines, activeOrders] = await Promise.all([
    Medicine.findAll({
      where: { isActive: true },
      include: [
        { model: Category, as: 'categoryDetail', attributes: ['id', 'name'] },
        { model: Inventory, as: 'inventory', attributes: ['minStockAlertThreshold', 'locationInWarehouse'] },
        { model: Supplier, as: 'supplier', attributes: ['id', 'name', 'email', 'phone'] },
      ],
      order: [['stock', 'ASC'], ['name', 'ASC']],
    }),
    Order.findAll({
      where: {
        status: { [Op.notIn]: ['Delivered', 'Cancelled'] },
      },
      include: [{ model: OrderItem, as: 'items', attributes: ['medicineId', 'quantity'] }],
    }),
  ]);

  // Map open-order demand per medicineId
  const demandByMed = new Map<number, { units: number; orderLabels: Set<string>; hasReplenishOrder: boolean }>();

  for (const rawOrd of activeOrders as any[]) {
    const normStatus = normalizeOrderStatus(rawOrd.status);
    if (!ACTIVE_PRE_PACK_STATUSES.has(normStatus) && !rawOrd.stockReplenishmentRequired) {
      continue;
    }

    const items = Array.isArray(rawOrd.items) ? rawOrd.items : [];
    for (const item of items) {
      const medId = Number(item.medicineId);
      if (!medId) continue;

      if (!demandByMed.has(medId)) {
        demandByMed.set(medId, { units: 0, orderLabels: new Set(), hasReplenishOrder: false });
      }
      const entry = demandByMed.get(medId)!;
      entry.units += Number(item.quantity || 0);
      entry.orderLabels.add(`#OD-${rawOrd.id} (${normStatus})`);
      if (normStatus === 'Stock Replenishment' || rawOrd.stockReplenishmentRequired) {
        entry.hasReplenishOrder = true;
      }
    }
  }

  const allItems: StockReplenishmentItem[] = (medicines as any[]).map((med) => {
    const plain = med.toJSON();
    const currentStock = Number(plain.stock ?? 0);
    const minThreshold = Math.max(1, Number(plain.inventory?.minStockAlertThreshold ?? 10));
    const demand = demandByMed.get(Number(plain.id));
    const pendingOrderUnits = demand?.units || 0;
    const linkedOrderIds = demand ? Array.from(demand.orderLabels) : [];
    const blockedOrdersCount = linkedOrderIds.length;

    const targetStock = Math.max(minThreshold, pendingOrderUnits);
    const deficit = Math.max(0, targetStock - currentStock);
    const recommendedOrderQty =
      currentStock <= 0
        ? Math.max(deficit, minThreshold, pendingOrderUnits, 10)
        : currentStock <= minThreshold
          ? Math.max(deficit, minThreshold - currentStock)
          : pendingOrderUnits > currentStock
            ? pendingOrderUnits - currentStock
            : 0;

    let stockStatus: StockReplenishmentItem['stockStatus'] = 'HEALTHY';
    if (currentStock <= 0 && (demand?.hasReplenishOrder || blockedOrdersCount > 0)) {
      stockStatus = 'CRITICAL - ORDER BLOCKED';
    } else if (currentStock <= 0) {
      stockStatus = 'OUT OF STOCK';
    } else if (currentStock <= minThreshold || pendingOrderUnits >= currentStock) {
      stockStatus = 'NEARING OUTAGE';
    }

    const needsRestock = stockStatus !== 'HEALTHY' || recommendedOrderQty > 0;

    return {
      medicineId: Number(plain.id),
      name: plain.name || '',
      genericName: plain.genericName || plain.composition || '',
      manufacturer: plain.manufacturer || '',
      category: plain.categoryDetail?.name || 'General',
      packSize: plain.packSize || '',
      currentStock,
      minThreshold,
      pendingOrderUnits,
      blockedOrdersCount,
      linkedOrderIds,
      recommendedOrderQty,
      stockStatus,
      warehouseLocation: plain.inventory?.locationInWarehouse || 'Unassigned',
      supplierName: plain.supplier?.name || 'No Supplier Assigned',
      supplierEmail: plain.supplier?.email || '',
      supplierPhone: plain.supplier?.phone || '',
      needsRestock,
    };
  });

  const priorityRank: Record<StockReplenishmentItem['stockStatus'], number> = {
    'CRITICAL - ORDER BLOCKED': 0,
    'OUT OF STOCK': 1,
    'NEARING OUTAGE': 2,
    HEALTHY: 3,
  };

  allItems.sort((a, b) => {
    const rankDiff = priorityRank[a.stockStatus] - priorityRank[b.stockStatus];
    if (rankDiff !== 0) return rankDiff;
    if (b.blockedOrdersCount !== a.blockedOrdersCount) return b.blockedOrdersCount - a.blockedOrdersCount;
    return a.currentStock - b.currentStock;
  });

  const outOfStockItems = allItems.filter((item) => item.currentStock <= 0);
  const nearingOutageItems = allItems.filter((item) => item.stockStatus === 'NEARING OUTAGE');
  const actionableItems = allItems.filter((item) => item.needsRestock);

  return {
    actionableItems,
    nearingOutageItems,
    outOfStockItems,
    allItems,
    summary: {
      totalMedicines: allItems.length,
      outOfStockCount: outOfStockItems.length,
      nearingOutageCount: nearingOutageItems.length,
      lowStockCount: nearingOutageItems.length,
      blockedOrderItemsCount: allItems.filter((i) => i.stockStatus === 'CRITICAL - ORDER BLOCKED').length,
      totalRecommendedUnits: actionableItems.reduce((sum, i) => sum + i.recommendedOrderQty, 0),
    },
  };
}

export function mapStockItemToExportRow(item: StockReplenishmentItem) {
  return {
    'Medicine ID': item.medicineId,
    'Brand / Medicine Name': item.name,
    'Generic / Salt': item.genericName,
    'Manufacturer': item.manufacturer,
    'Category': item.category,
    'Pack Size': item.packSize,
    'Stock Status': item.stockStatus,
    'Current Stock': item.currentStock,
    'Min Threshold': item.minThreshold,
    'Open Order Demand (Units)': item.pendingOrderUnits,
    'Qty to Stock Up (Order Qty)': item.recommendedOrderQty,
    'Blocked / Open Orders': item.linkedOrderIds.length > 0 ? item.linkedOrderIds.join(', ') : 'None',
    'Warehouse Location': item.warehouseLocation,
    'Supplier Name': item.supplierName,
    'Supplier Email': item.supplierEmail,
    'Supplier Phone': item.supplierPhone,
  };
}
