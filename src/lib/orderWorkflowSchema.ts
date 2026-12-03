import sequelize from '../config/database';
import { DataTypes } from 'sequelize';

let schemaEnsured = false;

/**
 * Ensures `remarks` and `stockReplenishmentRequired` columns exist on the `orders` table
 * without failing if the schema has already been altered or is SQLite in tests.
 */
export async function ensureOrderWorkflowColumns(): Promise<void> {
  if (schemaEnsured) return;
  try {
    const queryInterface = sequelize.getQueryInterface();
    const tableDesc = await queryInterface.describeTable('orders');

    if (!tableDesc.remarks) {
      await queryInterface.addColumn('orders', 'remarks', {
        type: DataTypes.TEXT,
        allowNull: true,
      });
      console.log('[OrderWorkflowSchema] Added `remarks` column to orders table.');
    }

    if (!tableDesc.stockReplenishmentRequired) {
      await queryInterface.addColumn('orders', 'stockReplenishmentRequired', {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
      });
      console.log('[OrderWorkflowSchema] Added `stockReplenishmentRequired` column to orders table.');
    }

    const orderItemDesc = await queryInterface.describeTable('order_items');
    if (!orderItemDesc.prescriptionId) {
      await queryInterface.addColumn('order_items', 'prescriptionId', {
        type: DataTypes.INTEGER,
        allowNull: true,
      });
      console.log('[OrderWorkflowSchema] Added `prescriptionId` column to order_items table.');
    }

    schemaEnsured = true;
  } catch (err: any) {
    console.warn('[OrderWorkflowSchema] Could not verify/add order workflow columns:', err?.message || err);
  }
}
