import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { API_URL } from '../config/env';
import { AlertService } from '../services/AlertService';

export const ORDER_WORKFLOW_STEPS = [
  'Order Pending',
  'Order Confirmed',
  'Prescription Review',
  'Stock Replenishment',
  'Packaging Pending',
  'Packed',
  'Dispatch Pending',
  'Dispatched',
  'Delivered',
];

export const ORDER_DEPARTMENTS = [
  'General',
  'Order Verification',
  'Pharmacy / Rx Review',
  'Inventory / Stock',
  'Packaging',
  'Dispatch / Logistics',
  'Delivery',
];

export const STEP_METADATA = {
  'Order Pending': {
    stepNumber: 1,
    department: 'Order Verification',
    isActionPendingState: true,
  },
  'Order Confirmed': {
    stepNumber: 2,
    department: 'Order Verification',
    isActionPendingState: false,
  },
  'Prescription Review': {
    stepNumber: 3,
    department: 'Pharmacy / Rx Review',
    isActionPendingState: true,
  },
  'Stock Replenishment': {
    stepNumber: 4,
    department: 'Inventory / Stock',
    isActionPendingState: true,
  },
  'Packaging Pending': {
    stepNumber: 5,
    department: 'Packaging',
    isActionPendingState: true,
  },
  Packed: {
    stepNumber: 6,
    department: 'Packaging',
    isActionPendingState: false,
  },
  'Dispatch Pending': {
    stepNumber: 7,
    department: 'Dispatch / Logistics',
    isActionPendingState: true,
  },
  Dispatched: {
    stepNumber: 8,
    department: 'Dispatch / Logistics',
    isActionPendingState: false,
  },
  Delivered: {
    stepNumber: 9,
    department: 'Delivery',
    isActionPendingState: false,
  },
};

const LEGACY_STATUS_MAP = {
  pending: 'Order Pending',
  'payment pending': 'Order Pending',
  'order pending': 'Order Pending',
  confirmed: 'Order Confirmed',
  'order confirmed': 'Order Confirmed',
  'prescription review': 'Prescription Review',
  'stock replenishment': 'Stock Replenishment',
  packaging: 'Packaging Pending',
  'packaging pending': 'Packaging Pending',
  packed: 'Packed',
  dispatch: 'Dispatch Pending',
  'dispatch pending': 'Dispatch Pending',
  shipped: 'Dispatched',
  'out for delivery': 'Dispatched',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export function normalizeOrderStatus(status) {
  if (!status) return 'Order Pending';
  const key = String(status).trim().toLowerCase();
  return LEGACY_STATUS_MAP[key] || 'Order Pending';
}

export function parseTrackingTimeline(raw) {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getOutOfStockItems(order) {
  const items = Array.isArray(order?.items) ? order.items : [];
  return items
    .filter((item) => item?.medicine && Number(item.medicine.stock ?? 0) <= 0)
    .map((item) => ({
      medicineId: Number(item.medicine.id || item.medicineId),
      name: item.medicine.name || `Medicine #${item.medicineId}`,
      stock: Number(item.medicine.stock ?? 0),
    }));
}

export function doesOrderNeedStockReplenishment(order) {
  if (!order) return false;
  if (order.stockReplenishmentRequired) return true;
  return getOutOfStockItems(order).length > 0;
}

export function isOrderPrescriptionAlreadyVerified(order) {
  if (!order) return false;
  const rxStatus = String(order?.prescription?.status || '').trim().toLowerCase();
  if (rxStatus === 'approved' || rxStatus === 'verified') {
    return true;
  }
  const items = Array.isArray(order?.items) ? order.items : [];
  if (items.length > 0 && items.every((item) => item?.medicine && !item.medicine.prescriptionRequired)) {
    return true;
  }
  return false;
}

export function validateDeliveryPaymentAuditControl(order, requestedStatus, incomingPaymentStatus) {
  if (!requestedStatus) return { allowed: true };
  const target = normalizeOrderStatus(requestedStatus);
  if (target !== 'Delivered') return { allowed: true };

  const effectivePayment = String(incomingPaymentStatus || order?.paymentStatus || 'Unpaid').trim();
  if (effectivePayment !== 'Paid') {
    const isCod = String(order?.paymentMethod || '').toUpperCase() === 'COD';
    return {
      allowed: false,
      isCod,
      message: isCod
        ? `Audit Control Block: COD Order #OD-${order?.id} cannot be marked Delivered while payment status is "${effectivePayment}". Collect COD payment and confirm paymentStatus = "Paid" first.`
        : `Audit Control Block: Prepaid/Online Order #OD-${order?.id} cannot be marked Delivered while payment status is "${effectivePayment}". Payment verification must be "Paid" first.`,
    };
  }
  return { allowed: true };
}

export function getNextAllowedStatuses(order) {
  const current = normalizeOrderStatus(order?.status);
  const rxVerified = isOrderPrescriptionAlreadyVerified(order);

  switch (current) {
    case 'Order Pending':
      return ['Order Confirmed', 'Cancelled'];
    case 'Order Confirmed':
      if (rxVerified) {
        return doesOrderNeedStockReplenishment(order)
          ? ['Stock Replenishment', 'Cancelled']
          : ['Packaging Pending', 'Cancelled'];
      }
      return ['Prescription Review', 'Cancelled'];
    case 'Prescription Review':
      return doesOrderNeedStockReplenishment(order)
        ? ['Stock Replenishment', 'Cancelled']
        : ['Packaging Pending', 'Cancelled'];
    case 'Stock Replenishment':
      return ['Packaging Pending', 'Cancelled'];
    case 'Packaging Pending':
      return ['Packed', 'Cancelled'];
    case 'Packed':
      return ['Dispatch Pending', 'Cancelled'];
    case 'Dispatch Pending':
      return ['Dispatched', 'Cancelled'];
    case 'Dispatched':
      return ['Delivered'];
    default:
      return [];
  }
}

export function getNextWorkflowStep(order) {
  const allowed = getNextAllowedStatuses(order).filter((s) => s !== 'Cancelled');
  return allowed[0] || null;
}

export function getOrderActivityChecklist(order) {
  const current = normalizeOrderStatus(order?.status);
  const timeline = parseTrackingTimeline(order?.trackingTimeline);
  const isCancelled = current === 'Cancelled';
  const currentIdx = isCancelled ? -1 : ORDER_WORKFLOW_STEPS.indexOf(current);
  const stockTriggered =
    doesOrderNeedStockReplenishment(order) ||
    current === 'Stock Replenishment' ||
    timeline.some((t) => normalizeOrderStatus(t.status) === 'Stock Replenishment');
  const rxAlreadyVerified = isOrderPrescriptionAlreadyVerified(order);
  const rxItems = Array.isArray(order?.items) ? order.items : [];
  const isPureOtc = rxItems.length > 0 && rxItems.every((i) => i?.medicine && !i.medicine.prescriptionRequired);

  return ORDER_WORKFLOW_STEPS.map((step, idx) => {
    const meta = STEP_METADATA[step];
    let stateLabel = 'Pending';
    let color = '#D97706';

    if (step === 'Stock Replenishment' && !stockTriggered) {
      stateLabel = 'Not Required';
      color = '#64748B';
    } else if (step === 'Prescription Review' && isPureOtc) {
      stateLabel = 'Not Required';
      color = '#64748B';
    } else if (step === 'Prescription Review' && rxAlreadyVerified && !isCancelled) {
      stateLabel = 'Completed';
      color = '#059669';
    } else if (isCancelled) {
      stateLabel = 'Cancelled';
      color = '#DC2626';
    } else if (idx < currentIdx || (idx === currentIdx && !meta.isActionPendingState)) {
      stateLabel = 'Completed';
      color = '#059669';
    }

    return {
      stepNumber: meta.stepNumber,
      step,
      department: meta.department,
      stateLabel,
      color,
    };
  });
}

export function isInvoiceReadyForPrint(status) {
  const norm = normalizeOrderStatus(status);
  return ['Packed', 'Dispatch Pending', 'Dispatched', 'Delivered'].includes(norm);
}

/**
 * Downloads a protected backend report or PDF using ReactNativeBlobUtil and opens a viewer.
 */
export async function downloadAuthorizedFile(apiPath, fileName, mimeType) {
  try {
    const token = await AsyncStorage.getItem('accessToken');
    const url = `${API_URL}${apiPath.startsWith('/') ? apiPath : `/${apiPath}`}`;
    const { dirs } = ReactNativeBlobUtil.fs;
    const path = `${Platform.OS === 'ios' ? dirs.DocumentDir : dirs.DownloadDir || dirs.DocumentDir}/${fileName}`;

    AlertService.show({ type: 'info', title: 'Downloading', message: `Preparing ${fileName}...` });

    const res = await ReactNativeBlobUtil.fetch('GET', url, {
      Authorization: token ? `Bearer ${token}` : '',
      'Accept-Encoding': 'identity',
    });

    const base64Str = res.base64();
    await ReactNativeBlobUtil.fs.writeFile(path, base64Str, 'base64');

    if (Platform.OS === 'ios') {
      ReactNativeBlobUtil.ios.previewDocument(path);
    } else {
      try {
        await ReactNativeBlobUtil.android.actionViewIntent(path, mimeType);
      } catch {
        AlertService.show({
          type: 'success',
          title: 'Downloaded',
          message: `Saved ${fileName} to Downloads.`,
        });
      }
    }
  } catch (err) {
    console.log('File download failed:', err);
    AlertService.show({ type: 'error', title: 'Download Failed', message: `Could not download ${fileName}` });
  }
}
