import {
  LogisticsProvider,
  ShipmentPayload,
  TrackingResponse,
  CreateShipmentResponse,
} from './types';

function formatShiprocketDate(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function cleanIndianPhone(rawPhone?: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return '9999999999';
}

function splitCustomerName(fullName?: string): { firstName: string; lastName: string } {
  const clean = String(fullName || 'Customer').trim();
  const parts = clean.split(/\s+/);
  if (parts.length <= 1) {
    return { firstName: clean || 'Customer', lastName: '.' };
  }
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}

export class ShiprocketProvider implements LogisticsProvider {
  private apiUrl: string;
  private email: string;
  private password: string;
  private staticToken: string;
  private pickupLocation: string;
  private channelId: string;
  private preferredCourierId: string;
  private isMockMode: boolean;

  private static cachedToken: string | null = null;
  private static tokenExpiresAt = 0;

  constructor() {
    this.apiUrl = (process.env.SHIPROCKET_API_URL || 'https://apiv2.shiprocket.in/v1/external').replace(/\/+$/, '');
    this.email = (process.env.SHIPROCKET_EMAIL || '').trim();
    this.password = (process.env.SHIPROCKET_PASSWORD || '').trim();
    this.staticToken = (process.env.SHIPROCKET_API_TOKEN || '').trim();
    this.pickupLocation = (process.env.SHIPROCKET_PICKUP_LOCATION || 'Primary').trim();
    this.channelId = (process.env.SHIPROCKET_CHANNEL_ID || '').trim();
    this.preferredCourierId = (process.env.SHIPROCKET_COURIER_ID || '').trim();
    this.isMockMode =
      process.env.SHIPROCKET_MOCK_MODE === 'true' ||
      process.env.LOGISTICS_MOCK_MODE === 'true';
  }

  /**
   * Authenticates against Shiprocket /auth/login and caches the Bearer token.
   */
  private async getAuthToken(forceRefresh = false): Promise<string> {
    if (this.isMockMode) return 'mock_shiprocket_token';
    if (this.staticToken) return this.staticToken;

    if (!forceRefresh && ShiprocketProvider.cachedToken && Date.now() < ShiprocketProvider.tokenExpiresAt) {
      return ShiprocketProvider.cachedToken;
    }

    if (!this.email || !this.password) {
      throw new Error('Shiprocket credentials missing (set SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD or SHIPROCKET_API_TOKEN).');
    }

    const res = await fetch(`${this.apiUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: this.email,
        password: this.password,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.token) {
      throw new Error(data?.message || `Shiprocket auth failed (${res.status})`);
    }

    ShiprocketProvider.cachedToken = data.token;
    // Shiprocket tokens remain valid ~10 days; refresh conservatively every 24h
    ShiprocketProvider.tokenExpiresAt = Date.now() + 24 * 60 * 60 * 1000;
    return data.token;
  }

  private async shiprocketFetch(path: string, init: RequestInit = {}): Promise<Response> {
    let token = await this.getAuthToken();
    const doFetch = (authToken: string) =>
      fetch(`${this.apiUrl}${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          ...(init.headers || {}),
        },
      });

    let res = await doFetch(token);
    if (res.status === 401 && !this.staticToken) {
      token = await this.getAuthToken(true);
      res = await doFetch(token);
    }
    return res;
  }

  async createShipment(payload: ShipmentPayload): Promise<CreateShipmentResponse> {
    if (this.isMockMode) {
      const randomAwb = 'SR' + Math.floor(100000000 + Math.random() * 900000000);
      return {
        success: true,
        trackingId: randomAwb,
        shipmentId: 'SR_SHIP_' + payload.orderId,
        courierName: 'Shiprocket (Mock)',
        message: 'Mock Shiprocket shipment created successfully',
      };
    }

    try {
      const { firstName, lastName } = splitCustomerName(payload.deliveryAddress.name);
      const computedSubTotal =
        payload.subTotal && payload.subTotal > 0
          ? payload.subTotal
          : payload.paymentMethod === 'COD' && payload.codAmount && payload.codAmount > 0
            ? payload.codAmount
            : payload.items.reduce((sum, i) => sum + Number(i.price || 0) * Number(i.quantity || 1), 0);

      const adhocPayload: Record<string, any> = {
        order_id: `OD-${payload.orderId}`,
        order_date: formatShiprocketDate(),
        pickup_location: this.pickupLocation,
        billing_customer_name: firstName,
        billing_last_name: lastName,
        billing_address: payload.deliveryAddress.street,
        billing_city: payload.deliveryAddress.city,
        billing_pincode: String(payload.deliveryAddress.zipCode || '').trim(),
        billing_state: payload.deliveryAddress.state,
        billing_country: payload.deliveryAddress.country || 'India',
        billing_email: payload.customerEmail || 'support@dosebox.in',
        billing_phone: cleanIndianPhone(payload.deliveryAddress.phone),
        shipping_is_billing: true,
        order_items: (payload.items || []).map((item, idx) => ({
          name: item.name || `Medicine Item ${idx + 1}`,
          sku: item.sku || `MED-${payload.orderId}-${idx + 1}`,
          units: Math.max(1, Number(item.quantity || 1)),
          selling_price: Math.max(0, Number(item.price || 0)),
        })),
        payment_method: payload.paymentMethod === 'COD' ? 'COD' : 'Prepaid',
        sub_total: Math.max(1, Number(computedSubTotal || 1)),
        length: 15,
        breadth: 12,
        height: 10,
        weight: Math.max(0.1, Number(payload.weightInKg || 0.5)),
      };

      if (this.channelId) {
        adhocPayload.channel_id = Number(this.channelId) || this.channelId;
      }

      const createRes = await this.shiprocketFetch('/orders/create/adhoc', {
        method: 'POST',
        body: JSON.stringify(adhocPayload),
      });

      const createData = await createRes.json().catch(() => ({}));
      if (!createRes.ok || !createData?.shipment_id) {
        return {
          success: false,
          message: createData?.message || 'Failed to create Shiprocket order',
        };
      }

      const shipmentId = String(createData.shipment_id);
      let awbCode = createData.awb_code ? String(createData.awb_code).trim() : '';
      let courierName = createData.courier_name ? String(createData.courier_name).trim() : 'Shiprocket';

      // Auto-assign AWB if Shiprocket order was created without an AWB yet
      if (!awbCode) {
        try {
          const assignBody: Record<string, any> = { shipment_id: createData.shipment_id };
          if (this.preferredCourierId) {
            assignBody.courier_id = Number(this.preferredCourierId) || this.preferredCourierId;
          }

          const awbRes = await this.shiprocketFetch('/courier/assign/awb', {
            method: 'POST',
            body: JSON.stringify(assignBody),
          });
          const awbData = await awbRes.json().catch(() => ({}));
          const assigned = awbData?.response?.data;
          if (awbRes.ok && assigned?.awb_code) {
            awbCode = String(assigned.awb_code).trim();
            if (assigned.courier_name) {
              courierName = String(assigned.courier_name).trim();
            }
          }
        } catch (awbErr) {
          console.warn('Shiprocket AWB auto-assign skipped/failed:', awbErr);
        }
      }

      return {
        success: true,
        trackingId: awbCode || undefined,
        shipmentId,
        courierName,
        message: awbCode
          ? 'Shiprocket shipment & AWB created'
          : 'Shiprocket order created (awaiting AWB assignment)',
      };
    } catch (error: any) {
      console.error('Shiprocket createShipment Error:', error);
      return {
        success: false,
        message: error.message || 'Shiprocket shipment error',
      };
    }
  }

  async trackShipment(trackingId: string): Promise<TrackingResponse | null> {
    if (this.isMockMode) {
      return {
        trackingId,
        courier: 'Shiprocket',
        status: 'In Transit',
        estimatedDeliveryDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
        checkpoints: [
          {
            status: 'Picked Up',
            desc: 'Shipment picked up by Shiprocket courier partner',
            time: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
            location: 'Fulfillment Hub',
          },
          {
            status: 'In Transit',
            desc: 'Shipment in transit to destination hub',
            time: new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString(),
            location: 'Regional Sort Center',
          },
        ],
      };
    }

    try {
      const response = await this.shiprocketFetch(`/courier/track/awb/${encodeURIComponent(trackingId)}`, {
        method: 'GET',
      });
      if (!response.ok) return null;

      const data = await response.json().catch(() => ({}));
      const trackData = data?.tracking_data;
      if (!trackData) return null;

      const summary = Array.isArray(trackData.shipment_track) ? trackData.shipment_track[0] || {} : {};
      const activities = Array.isArray(trackData.shipment_track_activities)
        ? trackData.shipment_track_activities
        : [];

      const checkpoints = activities.map((act: any) => ({
        status: act['sr-status-label'] || act.status || 'In Transit',
        desc: act.activity || act['sr-status-label'] || act.status || 'Tracking update',
        time: act.date ? new Date(act.date).toISOString() : new Date().toISOString(),
        location: act.location || '',
      }));

      return {
        trackingId,
        courier: summary.courier_name || 'Shiprocket',
        status: summary.current_status || 'In Transit',
        estimatedDeliveryDate: summary.edd || trackData.etd || undefined,
        checkpoints,
      };
    } catch (error) {
      console.error('Shiprocket trackShipment Error:', error);
      return null;
    }
  }

  async cancelShipment(trackingId: string): Promise<boolean> {
    if (this.isMockMode) return true;
    if (!trackingId) return false;

    try {
      const response = await this.shiprocketFetch('/orders/cancel/shipment/awbs', {
        method: 'POST',
        body: JSON.stringify({ awbs: [trackingId] }),
      });
      if (response.ok) return true;

      if (/^\d+$/.test(String(trackingId).trim())) {
        const orderCancelRes = await this.shiprocketFetch('/orders/cancel', {
          method: 'POST',
          body: JSON.stringify({ ids: [Number(trackingId)] }),
        });
        return orderCancelRes.ok;
      }

      return false;
    } catch (error) {
      console.error('Shiprocket cancelShipment Error:', error);
      return false;
    }
  }
}
