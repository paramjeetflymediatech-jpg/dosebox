import { DataTypes } from 'sequelize';
import sequelize from '../config/database';
import { Role } from '../models';
import { CANONICAL_STAFF_ROLES } from './rbac';

let rbacSchemaReady = false;

/**
 * Ensures `description` and `permissions` columns exist on `roles` table
 * and seeds the 5 canonical department/administrator roles if missing.
 */
export async function ensureRbacSchemaAndRoles(): Promise<void> {
  if (rbacSchemaReady) return;
  try {
    const queryInterface = sequelize.getQueryInterface();
    const tableDesc = await queryInterface.describeTable('roles');

    if (!tableDesc.description) {
      await queryInterface.addColumn('roles', 'description', {
        type: DataTypes.STRING,
        allowNull: true,
      });
    }

    if (!tableDesc.permissions) {
      await queryInterface.addColumn('roles', 'permissions', {
        type: DataTypes.TEXT,
        allowNull: true,
      });
    }

    // Seed canonical department & administrator roles idempotently
    for (const roleDef of CANONICAL_STAFF_ROLES) {
      const [role, created] = await Role.findOrCreate({
        where: { name: roleDef.name },
        defaults: {
          name: roleDef.name,
          description: roleDef.description,
          permissions: JSON.stringify(roleDef.defaultPermissions),
        },
      });

      if (!created) {
        const updates: any = {};
        if (!role.description) updates.description = roleDef.description;
        if (!role.permissions) updates.permissions = JSON.stringify(roleDef.defaultPermissions);
        if (Object.keys(updates).length > 0) {
          await role.update(updates);
        }
      }
    }

    // Ensure legacy roles also have baseline description/permissions if empty
    const legacyDefaults: Record<string, { description: string; permissions: string[] }> = {
      Admin: {
        description: CANONICAL_STAFF_ROLES[1].description,
        permissions: CANONICAL_STAFF_ROLES[1].defaultPermissions,
      },
      Pharmacist: {
        description: CANONICAL_STAFF_ROLES[2].description,
        permissions: CANONICAL_STAFF_ROLES[2].defaultPermissions,
      },
      Customer: {
        description: 'Standard customer account for ordering medicines and tracking deliveries.',
        permissions: [],
      },
    };

    for (const [legacyName, def] of Object.entries(legacyDefaults)) {
      const r = await Role.findOne({ where: { name: legacyName } });
      if (r && (!r.permissions || !r.description)) {
        await r.update({
          description: r.description || def.description,
          permissions: r.permissions || JSON.stringify(def.permissions),
        });
      }
    }

    rbacSchemaReady = true;
  } catch (err: any) {
    console.warn('[RBAC Schema Warning]:', err?.message || err);
  }
}
