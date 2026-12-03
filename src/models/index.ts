import { Model, DataTypes } from 'sequelize';
import type { Optional } from 'sequelize';
import sequelize from '../config/database';


// ----------------------------------------------------
// 1. ROLE
// ----------------------------------------------------
export interface RoleAttributes {
  id: number;
  name: string;
  description?: string;
  permissions?: string; // JSON array of PermissionKey strings
}
export class Role extends Model<RoleAttributes, Optional<RoleAttributes, 'id' | 'description' | 'permissions'>> implements RoleAttributes {
  declare id: number;
  declare name: string;
  declare description?: string;
  declare permissions?: string;
}
Role.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING, allowNull: false, unique: true },
    description: { type: DataTypes.STRING, allowNull: true },
    permissions: { type: DataTypes.TEXT, allowNull: true },
  },
  { sequelize, modelName: 'Role', tableName: 'roles', timestamps: false }
);

// ----------------------------------------------------
// DoseboxTokenTransaction
// ----------------------------------------------------
export interface DoseboxTokenTransactionAttributes {
  id: number;
  userId: number;
  orderId?: number;
  type: string; // 'Earned' | 'Redeemed' | 'Refund'
  tokens: number;
  bonusTokens?: number;
  description?: string;
}
export class DoseboxTokenTransaction extends Model<DoseboxTokenTransactionAttributes, Optional<DoseboxTokenTransactionAttributes, 'id' | 'orderId' | 'bonusTokens' | 'description'>> implements DoseboxTokenTransactionAttributes {
  declare id: number;
  declare userId: number;
  declare orderId?: number;
  declare type: string;
  declare tokens: number;
  declare bonusTokens?: number;
  declare description?: string;
}
DoseboxTokenTransaction.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    orderId: { type: DataTypes.INTEGER, allowNull: true },
    type: { type: DataTypes.STRING, allowNull: false },
    tokens: { type: DataTypes.INTEGER, allowNull: false },
    bonusTokens: { type: DataTypes.INTEGER, defaultValue: 0 },
    description: { type: DataTypes.STRING, allowNull: true },
  },
  { sequelize, modelName: 'DoseboxTokenTransaction', tableName: 'dosebox_token_transactions', timestamps: true }
);

// ----------------------------------------------------
// 2. USER
// ----------------------------------------------------
export interface UserAttributes {
  id: number;
  name: string;
  email: string;
  password?: string;
  googleId?: string;
  appleId?: string;
  phone?: string;
  avatar?: string;
  doseboxTokens?: number;
  tokenRefundCount?: number;
  roleId: number;
  status: string; // 'active' | 'inactive'
  age?: number;
  gender?: string;
  bloodGroup?: string;
  height?: string;
  weight?: string;
  address?: string;
  resetOtp?: string | null;
  resetOtpExpires?: Date | null;
  fcmToken?: string | null;
  dlNo?: string;
  gstin?: string;
}
export class User extends Model<UserAttributes, Optional<UserAttributes, 'id' | 'password' | 'googleId' | 'appleId' | 'phone' | 'avatar' | 'doseboxTokens' | 'tokenRefundCount' | 'status' | 'age' | 'gender' | 'bloodGroup' | 'height' | 'weight' | 'address' | 'resetOtp' | 'resetOtpExpires' | 'fcmToken' | 'dlNo' | 'gstin'>> implements UserAttributes {
  declare id: number;
  declare name: string;
  declare email: string;
  declare password?: string;
  declare googleId?: string;
  declare appleId?: string;
  declare phone?: string;
  declare avatar?: string;
  declare doseboxTokens?: number;
  declare tokenRefundCount?: number;
  declare roleId: number;
  declare status: string;
  declare age?: number;
  declare gender?: string;
  declare bloodGroup?: string;
  declare height?: string;
  declare weight?: string;
  declare address?: string;
  declare role?: Role;
  declare resetOtp?: string | null;
  declare resetOtpExpires?: Date | null;
  declare fcmToken?: string | null;
  declare dlNo?: string;
  declare gstin?: string;
}
User.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING, allowNull: false },
    email: { type: DataTypes.STRING, allowNull: false, unique: true },
    password: { type: DataTypes.STRING, allowNull: true },
    googleId: { type: DataTypes.STRING, allowNull: true },
    appleId: { type: DataTypes.STRING, allowNull: true },
    phone: { type: DataTypes.STRING, allowNull: true },
    avatar: { type: DataTypes.STRING, allowNull: true },
    doseboxTokens: { type: DataTypes.INTEGER, defaultValue: 0 },
    tokenRefundCount: { type: DataTypes.INTEGER, defaultValue: 0 },
    roleId: { type: DataTypes.INTEGER, allowNull: false },
    status: { type: DataTypes.STRING, defaultValue: 'active' },
    age: { type: DataTypes.INTEGER, allowNull: true },
    gender: { type: DataTypes.STRING, allowNull: true },
    bloodGroup: { type: DataTypes.STRING, allowNull: true },
    height: { type: DataTypes.STRING, allowNull: true },
    weight: { type: DataTypes.STRING, allowNull: true },
    address: { type: DataTypes.TEXT, allowNull: true },
    resetOtp: { type: DataTypes.STRING, allowNull: true },
    resetOtpExpires: { type: DataTypes.DATE, allowNull: true },
    fcmToken: { type: DataTypes.STRING, allowNull: true },
    dlNo: { type: DataTypes.STRING, allowNull: true },
    gstin: { type: DataTypes.STRING, allowNull: true },
  },
  { sequelize, modelName: 'User', tableName: 'users', timestamps: true }
);

// ----------------------------------------------------
// 3. ADDRESS
// ----------------------------------------------------
export interface AddressAttributes {
  id: number;
  userId: number;
  title: string; // e.g. 'Home', 'Work'
  street: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
  isDefault: boolean;
}
export class Address extends Model<AddressAttributes, Optional<AddressAttributes, 'id' | 'isDefault'>> implements AddressAttributes {
  declare id: number;
  declare userId: number;
  declare title: string;
  declare street: string;
  declare city: string;
  declare state: string;
  declare zipCode: string;
  declare country: string;
  declare isDefault: boolean;
}
Address.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    title: { type: DataTypes.STRING, allowNull: false },
    street: { type: DataTypes.STRING, allowNull: false },
    city: { type: DataTypes.STRING, allowNull: false },
    state: { type: DataTypes.STRING, allowNull: false },
    zipCode: { type: DataTypes.STRING, allowNull: false },
    country: { type: DataTypes.STRING, defaultValue: 'India' },
    isDefault: { type: DataTypes.BOOLEAN, defaultValue: false },
  },
  { sequelize, modelName: 'Address', tableName: 'addresses', timestamps: true }
);

// ----------------------------------------------------
// 4. CATEGORY
// ----------------------------------------------------
export interface CategoryAttributes {
  id: number;
  name: string;
  slug: string;
  description?: string;
  image?: string;
  isActive?: boolean;
}
export class Category extends Model<CategoryAttributes, Optional<CategoryAttributes, 'id' | 'description' | 'image' | 'isActive'>> implements CategoryAttributes {
  declare id: number;
  declare name: string;
  declare slug: string;
  declare description?: string;
  declare image?: string;
  declare isActive: boolean;
}
Category.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING, allowNull: false },
    slug: { type: DataTypes.STRING, allowNull: false, unique: true },
    description: { type: DataTypes.TEXT, allowNull: true },
    image: { type: DataTypes.STRING, allowNull: true },
    isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
  },
  { sequelize, modelName: 'Category', tableName: 'categories', timestamps: true }
);

// ----------------------------------------------------
// 5. BRAND
// ----------------------------------------------------
export interface BrandAttributes {
  id: number;
  name: string;
  slug: string;
  description?: string;
  logo?: string;
}
export class Brand extends Model<BrandAttributes, Optional<BrandAttributes, 'id' | 'description' | 'logo'>> implements BrandAttributes {
  declare id: number;
  declare name: string;
  declare slug: string;
  declare description?: string;
  declare logo?: string;
}
Brand.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING, allowNull: false },
    slug: { type: DataTypes.STRING, allowNull: false, unique: true },
    description: { type: DataTypes.TEXT, allowNull: true },
    logo: { type: DataTypes.STRING, allowNull: true },
  },
  { sequelize, modelName: 'Brand', tableName: 'brands', timestamps: true }
);

// ----------------------------------------------------
// 6. MEDICINE
// ----------------------------------------------------
export interface MedicineAttributes {
  id: number;
  name: string;
  genericName: string;
  brandId: number;
  manufacturer: string;
  composition: string;
  dosage: string;
  packSize?: string;
  description?: string;
  sideEffects?: string;
  storageInstructions?: string;
  papOffer?: string;
  prescriptionRequired: boolean;
  price: number;
  discountPrice?: number;
  stock: number;
  images: string; // JSON array string
  categoryId: number;
  supplierId?: number;
  hsnCode?: string;
  contentStatus: 'Draft' | 'Under Review' | 'Approved' | 'Rejected';
  aiModelUsed?: string;
  promptVersion?: string;
  lastReviewedAt?: Date;
  verifierName?: string;
  verifierRegNo?: string;
  isColdChain?: boolean;
  isActive?: boolean;
}
export class Medicine extends Model<MedicineAttributes, Optional<MedicineAttributes, 'id' | 'description' | 'sideEffects' | 'storageInstructions' | 'papOffer' | 'packSize' | 'discountPrice' | 'prescriptionRequired' | 'stock' | 'images' | 'isColdChain' | 'contentStatus' | 'aiModelUsed' | 'promptVersion' | 'lastReviewedAt' | 'hsnCode'>> implements MedicineAttributes {
  declare id: number;
  declare name: string;
  declare genericName: string;
  declare brandId: number;
  declare manufacturer: string;
  declare composition: string;
  declare dosage: string;
  declare packSize?: string;
  declare description?: string;
  declare sideEffects?: string;
  declare storageInstructions?: string;
  declare papOffer?: string;
  declare prescriptionRequired: boolean;
  declare price: number;
  declare discountPrice?: number;
  declare stock: number;
  declare images: string;
  declare categoryId: number;
  declare supplierId?: number;
  declare hsnCode?: string;
  declare contentStatus: 'Draft' | 'Under Review' | 'Approved' | 'Rejected';
  declare aiModelUsed?: string;
  declare promptVersion?: string;
  declare lastReviewedAt?: Date;
  declare verifierName?: string;
  declare verifierRegNo?: string;
  declare isColdChain?: boolean;
  declare isActive?: boolean;
}
Medicine.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING, allowNull: false },
    genericName: { type: DataTypes.STRING, allowNull: false },
    brandId: { type: DataTypes.INTEGER, allowNull: false },
    manufacturer: { type: DataTypes.STRING, allowNull: false },
    composition: { type: DataTypes.STRING, allowNull: false },
    dosage: { type: DataTypes.TEXT, allowNull: false },
    packSize: { type: DataTypes.STRING, allowNull: true },
    description: { type: DataTypes.TEXT, allowNull: true },
    sideEffects: { type: DataTypes.TEXT, allowNull: true },
    storageInstructions: { type: DataTypes.TEXT, allowNull: true },
    papOffer: { type: DataTypes.TEXT, allowNull: true },
    prescriptionRequired: { type: DataTypes.BOOLEAN, defaultValue: true },
    price: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    discountPrice: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    stock: { type: DataTypes.INTEGER, defaultValue: 0 },
    images: { type: DataTypes.TEXT, defaultValue: '[]' },
    categoryId: { type: DataTypes.INTEGER, allowNull: false },
    supplierId: { type: DataTypes.INTEGER, allowNull: true },
    hsnCode: { type: DataTypes.STRING, allowNull: true },
    contentStatus: { type: DataTypes.ENUM('Draft', 'Under Review', 'Approved', 'Rejected'), defaultValue: 'Draft' },
    aiModelUsed: { type: DataTypes.STRING, allowNull: true },
    promptVersion: { type: DataTypes.STRING, allowNull: true },
    lastReviewedAt: { type: DataTypes.DATE, allowNull: true },
    verifierName: { type: DataTypes.STRING, allowNull: true },
    verifierRegNo: { type: DataTypes.STRING, allowNull: true },
    isColdChain: { type: DataTypes.BOOLEAN, defaultValue: false },
    isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
  },
  { sequelize, modelName: 'Medicine', tableName: 'medicines', timestamps: true }
);

// ----------------------------------------------------
// 6.1. MEDICINE SECTION (Dynamic Sections)
// ----------------------------------------------------
export interface MedicineSectionAttributes {
  id: number;
  medicineId: number;
  title: string;
  content: string;
  sortOrder: number;
}
export class MedicineSection extends Model<MedicineSectionAttributes, Optional<MedicineSectionAttributes, 'id' | 'sortOrder'>> implements MedicineSectionAttributes {
  declare id: number;
  declare medicineId: number;
  declare title: string;
  declare content: string;
  declare sortOrder: number;
}
MedicineSection.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    medicineId: { type: DataTypes.INTEGER, allowNull: false },
    title: { type: DataTypes.STRING, allowNull: false },
    content: { type: DataTypes.TEXT, allowNull: false },
    sortOrder: { type: DataTypes.INTEGER, defaultValue: 0 },
  },
  { sequelize, modelName: 'MedicineSection', tableName: 'medicine_sections', timestamps: true }
);

// ----------------------------------------------------
// 7. INVENTORY
// ----------------------------------------------------
export interface InventoryAttributes {
  id: number;
  medicineId: number;
  minStockAlertThreshold: number;
  locationInWarehouse?: string;
}
export class Inventory extends Model<InventoryAttributes, Optional<InventoryAttributes, 'id' | 'locationInWarehouse'>> implements InventoryAttributes {
  declare id: number;
  declare medicineId: number;
  declare minStockAlertThreshold: number;
  declare locationInWarehouse?: string;
}
Inventory.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    medicineId: { type: DataTypes.INTEGER, allowNull: false },
    minStockAlertThreshold: { type: DataTypes.INTEGER, defaultValue: 10 },
    locationInWarehouse: { type: DataTypes.STRING, allowNull: true },
  },
  { sequelize, modelName: 'Inventory', tableName: 'inventory', timestamps: true }
);

// ----------------------------------------------------
// 9. ORDER
// ----------------------------------------------------
export interface OrderAttributes {
  id: number;
  userId: number;
  prescriptionId?: number;
  status: string; // 'Order Pending' | 'Order Confirmed' | 'Prescription Review' | 'Stock Replenishment' | 'Packaging Pending' | 'Packed' | 'Dispatch Pending' | 'Dispatched' | 'Delivered' | 'Cancelled'
  totalAmount: number;
  discountAmount: number;
  gstAmount: number;
  finalAmount: number;
  paymentStatus: string; // 'Unpaid' | 'Paid' | 'Failed' | 'Refunded'
  paymentMethod: string; // 'COD' | 'Razorpay' | 'PhonePe'
  trackingTimeline: string; // JSON Array string
  couponId?: number;
  shippingAddressId: number;
  transactionId?: string;
  refundedToPoints?: boolean;
  cancelledBy?: string; // 'customer' | 'admin'
  cancelReason?: string;
  refundMethod?: string; // 'bank' | 'tokens'
  refundStatus?: string; // 'None' | 'Pending' | 'Processed'
  refundTransactionId?: string;
  courierName?: string;
  trackingId?: string;
  shipmentId?: string;
  tokensUsed?: number;
  remarks?: string;
  stockReplenishmentRequired?: boolean;
}
export class Order extends Model<OrderAttributes, Optional<OrderAttributes, 'id' | 'prescriptionId' | 'status' | 'discountAmount' | 'gstAmount' | 'paymentStatus' | 'paymentMethod' | 'trackingTimeline' | 'couponId' | 'transactionId' | 'refundedToPoints' | 'cancelledBy' | 'cancelReason' | 'refundMethod' | 'refundStatus' | 'refundTransactionId' | 'courierName' | 'trackingId' | 'shipmentId' | 'remarks' | 'stockReplenishmentRequired'>> implements OrderAttributes {
  declare id: number;
  declare userId: number;
  declare prescriptionId?: number;
  declare status: string;
  declare totalAmount: number;
  declare discountAmount: number;
  declare gstAmount: number;
  declare finalAmount: number;
  declare paymentStatus: string;
  declare paymentMethod: string;
  declare trackingTimeline: string;
  declare couponId?: number;
  declare shippingAddressId: number;
  declare transactionId?: string;
  declare refundedToPoints?: boolean;
  declare cancelledBy?: string;
  declare cancelReason?: string;
  declare refundMethod?: string;
  declare refundStatus?: string;
  declare refundTransactionId?: string;
  declare courierName?: string;
  declare trackingId?: string;
  declare shipmentId?: string;
  declare tokensUsed?: number;
  declare remarks?: string;
  declare stockReplenishmentRequired?: boolean;
}
Order.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    prescriptionId: { type: DataTypes.INTEGER, allowNull: true },
    status: { type: DataTypes.STRING, defaultValue: 'Order Pending' },
    totalAmount: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    discountAmount: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0.00 },
    gstAmount: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0.00 },
    finalAmount: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    paymentStatus: { type: DataTypes.STRING, defaultValue: 'Unpaid' },
    paymentMethod: { type: DataTypes.STRING, defaultValue: 'COD' },
    trackingTimeline: { type: DataTypes.TEXT, defaultValue: '[]' },
    couponId: { type: DataTypes.INTEGER, allowNull: true },
    shippingAddressId: { type: DataTypes.INTEGER, allowNull: false },
    transactionId: { type: DataTypes.STRING, allowNull: true },
    refundedToPoints: { type: DataTypes.BOOLEAN, defaultValue: false },
    cancelledBy: { type: DataTypes.STRING, allowNull: true },
    cancelReason: { type: DataTypes.TEXT, allowNull: true },
    refundMethod: { type: DataTypes.STRING, allowNull: true },
    refundStatus: { type: DataTypes.STRING, defaultValue: 'None' },
    refundTransactionId: { type: DataTypes.STRING, allowNull: true },
    courierName: { type: DataTypes.STRING, allowNull: true },
    trackingId: { type: DataTypes.STRING, allowNull: true },
    shipmentId: { type: DataTypes.STRING, allowNull: true },
    tokensUsed: { type: DataTypes.INTEGER, defaultValue: 0 },
    remarks: { type: DataTypes.TEXT, allowNull: true },
    stockReplenishmentRequired: { type: DataTypes.BOOLEAN, defaultValue: false },
  },
  { sequelize, modelName: 'Order', tableName: 'orders', timestamps: true }
);

// ----------------------------------------------------
// 10. ORDER ITEM
// ----------------------------------------------------
export interface OrderItemAttributes {
  id: number;
  orderId: number;
  medicineId: number;
  quantity: number;
  price: number;
  prescriptionId?: number | null;
}
export class OrderItem extends Model<OrderItemAttributes, Optional<OrderItemAttributes, 'id' | 'prescriptionId'>> implements OrderItemAttributes {
  declare id: number;
  declare orderId: number;
  declare medicineId: number;
  declare quantity: number;
  declare price: number;
  declare prescriptionId?: number | null;
}
OrderItem.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    orderId: { type: DataTypes.INTEGER, allowNull: false },
    medicineId: { type: DataTypes.INTEGER, allowNull: false },
    quantity: { type: DataTypes.INTEGER, allowNull: false },
    price: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    prescriptionId: { type: DataTypes.INTEGER, allowNull: true },
  },
  { sequelize, modelName: 'OrderItem', tableName: 'order_items', timestamps: false }
);

// ----------------------------------------------------
// 11. PAYMENT
// ----------------------------------------------------
export interface PaymentAttributes {
  id: number;
  orderId: number;
  transactionId: string;
  paymentMethod: string;
  amount: number;
  status: string; // 'Pending' | 'Completed' | 'Failed'
}
export class Payment extends Model<PaymentAttributes, Optional<PaymentAttributes, 'id' | 'status'>> implements PaymentAttributes {
  declare id: number;
  declare orderId: number;
  declare transactionId: string;
  declare paymentMethod: string;
  declare amount: number;
  declare status: string;
}
Payment.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    orderId: { type: DataTypes.INTEGER, allowNull: false },
    transactionId: { type: DataTypes.STRING, allowNull: false },
    paymentMethod: { type: DataTypes.STRING, allowNull: false },
    amount: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    status: { type: DataTypes.STRING, defaultValue: 'Pending' },
  },
  { sequelize, modelName: 'Payment', tableName: 'payments', timestamps: true }
);

// ----------------------------------------------------
// 12. COUPON
// ----------------------------------------------------
export interface CouponAttributes {
  id: number;
  code: string;
  discountType: string; // 'Percentage' | 'Fixed'
  discountValue: number;
  minOrderValue: number;
  maxDiscount?: number;
  expiryDate: Date;
  active: boolean;
}
export class Coupon extends Model<CouponAttributes, Optional<CouponAttributes, 'id' | 'maxDiscount' | 'active'>> implements CouponAttributes {
  declare id: number;
  declare code: string;
  declare discountType: string;
  declare discountValue: number;
  declare minOrderValue: number;
  declare maxDiscount?: number;
  declare expiryDate: Date;
  declare active: boolean;
}
Coupon.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    code: { type: DataTypes.STRING, allowNull: false, unique: true },
    discountType: { type: DataTypes.STRING, defaultValue: 'Percentage' },
    discountValue: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    minOrderValue: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0.00 },
    maxDiscount: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    expiryDate: { type: DataTypes.DATE, allowNull: false },
    active: { type: DataTypes.BOOLEAN, defaultValue: true },
  },
  { sequelize, modelName: 'Coupon', tableName: 'coupons', timestamps: true }
);

// ----------------------------------------------------
// 13. REVIEW
// ----------------------------------------------------
export interface ReviewAttributes {
  id: number;
  userId: number;
  medicineId: number;
  rating: number;
  comment?: string;
}
export class Review extends Model<ReviewAttributes, Optional<ReviewAttributes, 'id' | 'comment'>> implements ReviewAttributes {
  declare id: number;
  declare userId: number;
  declare medicineId: number;
  declare rating: number;
  declare comment?: string;
}
Review.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    medicineId: { type: DataTypes.INTEGER, allowNull: false },
    rating: { type: DataTypes.INTEGER, allowNull: false },
    comment: { type: DataTypes.TEXT, allowNull: true },
  },
  { sequelize, modelName: 'Review', tableName: 'reviews', timestamps: true }
);

// ----------------------------------------------------
// 14. BLOG
// ----------------------------------------------------
export interface BlogAttributes {
  id: number;
  title: string;
  slug: string;
  content: string;
  authorId: number;
  category: string;
  tags?: string; // comma-separated
  readTime: string;
  coverImage?: string;
  seoTitle?: string;
  seoDescription?: string;
}
export class Blog extends Model<BlogAttributes, Optional<BlogAttributes, 'id' | 'tags' | 'coverImage' | 'seoTitle' | 'seoDescription'>> implements BlogAttributes {
  declare id: number;
  declare title: string;
  declare slug: string;
  declare content: string;
  declare authorId: number;
  declare category: string;
  declare tags?: string;
  declare readTime: string;
  declare coverImage?: string;
  declare seoTitle?: string;
  declare seoDescription?: string;
}
Blog.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    title: { type: DataTypes.STRING, allowNull: false },
    slug: { type: DataTypes.STRING, allowNull: false, unique: true },
    content: { type: DataTypes.TEXT, allowNull: false },
    authorId: { type: DataTypes.INTEGER, allowNull: false },
    category: { type: DataTypes.STRING, allowNull: false },
    tags: { type: DataTypes.STRING, allowNull: true },
    readTime: { type: DataTypes.STRING, defaultValue: '5 mins' },
    coverImage: { type: DataTypes.STRING, allowNull: true },
    seoTitle: { type: DataTypes.STRING, allowNull: true },
    seoDescription: { type: DataTypes.TEXT, allowNull: true },
  },
  { sequelize, modelName: 'Blog', tableName: 'blogs', timestamps: true }
);

// ----------------------------------------------------
// 15. DOCTOR
// ----------------------------------------------------
export interface DoctorAttributes {
  id: number;
  name: string;
  specialization: string;
  experience: number; // in years
  fees: number;
  availability: string; // JSON representation of slots
  avatar?: string;
  rating: number;
}
export class Doctor extends Model<DoctorAttributes, Optional<DoctorAttributes, 'id' | 'avatar' | 'rating'>> implements DoctorAttributes {
  declare id: number;
  declare name: string;
  declare specialization: string;
  declare experience: number;
  declare fees: number;
  declare availability: string;
  declare avatar?: string;
  declare rating: number;
}
Doctor.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING, allowNull: false },
    specialization: { type: DataTypes.STRING, allowNull: false },
    experience: { type: DataTypes.INTEGER, allowNull: false },
    fees: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    availability: { type: DataTypes.TEXT, defaultValue: '[]' },
    avatar: { type: DataTypes.STRING, allowNull: true },
    rating: { type: DataTypes.DECIMAL(2, 1), defaultValue: 5.0 },
  },
  { sequelize, modelName: 'Doctor', tableName: 'doctors', timestamps: true }
);

// ----------------------------------------------------
// 16. APPOINTMENT
// ----------------------------------------------------
export interface AppointmentAttributes {
  id: number;
  userId: number;
  doctorId: number;
  dateTime: Date;
  type: string; // 'Video' | 'Chat'
  status: string; // 'Scheduled' | 'Completed' | 'Cancelled'
  notes?: string;
  meetLink?: string;
}
export class Appointment extends Model<AppointmentAttributes, Optional<AppointmentAttributes, 'id' | 'type' | 'status' | 'notes' | 'meetLink'>> implements AppointmentAttributes {
  declare id: number;
  declare userId: number;
  declare doctorId: number;
  declare dateTime: Date;
  declare type: string;
  declare status: string;
  declare notes?: string;
  declare meetLink?: string;
}
Appointment.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    doctorId: { type: DataTypes.INTEGER, allowNull: false },
    dateTime: { type: DataTypes.DATE, allowNull: false },
    type: { type: DataTypes.STRING, defaultValue: 'Video' },
    status: { type: DataTypes.STRING, defaultValue: 'Scheduled' },
    notes: { type: DataTypes.TEXT, allowNull: true },
    meetLink: { type: DataTypes.STRING, allowNull: true },
  },
  { sequelize, modelName: 'Appointment', tableName: 'appointments', timestamps: true }
);

// ----------------------------------------------------
// 17. NOTIFICATION
// ----------------------------------------------------
export interface NotificationAttributes {
  id: number;
  userId: number;
  title: string;
  message: string;
  read: boolean;
}
export class Notification extends Model<NotificationAttributes, Optional<NotificationAttributes, 'id' | 'read'>> implements NotificationAttributes {
  declare id: number;
  declare userId: number;
  declare title: string;
  declare message: string;
  declare read: boolean;
}
Notification.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    title: { type: DataTypes.STRING, allowNull: false },
    message: { type: DataTypes.TEXT, allowNull: false },
    read: { type: DataTypes.BOOLEAN, defaultValue: false },
  },
  { sequelize, modelName: 'Notification', tableName: 'notifications', timestamps: true }
);

// ----------------------------------------------------
// 18. SETTING
// ----------------------------------------------------
export interface SettingAttributes {
  id: number;
  key: string;
  value: string;
}
export class Setting extends Model<SettingAttributes, Optional<SettingAttributes, 'id'>> implements SettingAttributes {
  declare id: number;
  declare key: string;
  declare value: string;
}
Setting.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    key: { type: DataTypes.STRING, allowNull: false, unique: true },
    value: { type: DataTypes.TEXT, allowNull: false },
  },
  { sequelize, modelName: 'Setting', tableName: 'settings', timestamps: false }
);

// ----------------------------------------------------
// 19. PAGEMETA (SEO)
// ----------------------------------------------------
export interface PageMetaAttributes {
  id: number;
  routePath: string;
  title: string;
  description: string;
  keywords: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
}
export class PageMeta extends Model<PageMetaAttributes, Optional<PageMetaAttributes, 'id' | 'ogTitle' | 'ogDescription' | 'ogImage'>> implements PageMetaAttributes {
  declare id: number;
  declare routePath: string;
  declare title: string;
  declare description: string;
  declare keywords: string;
  declare ogTitle?: string;
  declare ogDescription?: string;
  declare ogImage?: string;
}
PageMeta.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    routePath: { type: DataTypes.STRING, allowNull: false, unique: true },
    title: { type: DataTypes.STRING, allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: false },
    keywords: { type: DataTypes.TEXT, allowNull: false },
    ogTitle: { type: DataTypes.STRING, allowNull: true },
    ogDescription: { type: DataTypes.TEXT, allowNull: true },
    ogImage: { type: DataTypes.STRING, allowNull: true },
  },
  { sequelize, modelName: 'PageMeta', tableName: 'page_meta', timestamps: true }
);

// ----------------------------------------------------
// 20. BANNER
// ----------------------------------------------------
export interface BannerAttributes {
  id: number;
  title: string;
  subtitle?: string;
  image: string;
  link: string;
  type: string; // 'Hero' | 'Promo'
  active: boolean;
}
export class Banner extends Model<BannerAttributes, Optional<BannerAttributes, 'id' | 'subtitle' | 'active'>> implements BannerAttributes {
  declare id: number;
  declare title: string;
  declare subtitle?: string;
  declare image: string;
  declare link: string;
  declare type: string;
  declare active: boolean;
}
Banner.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    title: { type: DataTypes.STRING, allowNull: false },
    subtitle: { type: DataTypes.STRING, allowNull: true },
    image: { type: DataTypes.STRING, allowNull: false },
    link: { type: DataTypes.STRING, allowNull: false },
    type: { type: DataTypes.STRING, defaultValue: 'Hero' },
    active: { type: DataTypes.BOOLEAN, defaultValue: true },
  },
  { sequelize, modelName: 'Banner', tableName: 'banners', timestamps: true }
);

// ====================================================
// RELATIONSHIPS & ASSOCIATIONS
// ====================================================

// Role & User
Role.hasMany(User, { foreignKey: 'roleId', as: 'users' });
User.belongsTo(Role, { foreignKey: 'roleId', as: 'role' });

// User & Address
User.hasMany(Address, { foreignKey: 'userId', as: 'addresses' });
Address.belongsTo(User, { foreignKey: 'userId', as: 'user' });

// User & Order
User.hasMany(Order, { foreignKey: 'userId', as: 'orders' });
Order.belongsTo(User, { foreignKey: 'userId', as: 'user' });

// Category & Medicine
Category.hasMany(Medicine, { foreignKey: 'categoryId', as: 'medicines' });
Medicine.belongsTo(Category, { foreignKey: 'categoryId', as: 'categoryDetail' });

// Brand & Medicine
Brand.hasMany(Medicine, { foreignKey: 'brandId', as: 'medicines' });
Medicine.belongsTo(Brand, { foreignKey: 'brandId', as: 'brand' });

// Medicine & Inventory
Medicine.hasOne(Inventory, { foreignKey: 'medicineId', as: 'inventory' });
Inventory.belongsTo(Medicine, { foreignKey: 'medicineId', as: 'medicine' });

// Medicine & MedicineSection
Medicine.hasMany(MedicineSection, { foreignKey: 'medicineId', as: 'sections', onDelete: 'CASCADE' });
MedicineSection.belongsTo(Medicine, { foreignKey: 'medicineId', as: 'medicine' });

// ----------------------------------------------------
// NEW: SUPPLIER
// ----------------------------------------------------
export interface SupplierAttributes {
  id: number;
  name: string;
  email: string;
  phone: string;
  address?: string;
}
export class Supplier extends Model<SupplierAttributes, Optional<SupplierAttributes, 'id' | 'address'>> implements SupplierAttributes {
  declare id: number;
  declare name: string;
  declare email: string;
  declare phone: string;
  declare address?: string;
}
Supplier.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING, allowNull: false },
    email: { type: DataTypes.STRING, allowNull: false },
    phone: { type: DataTypes.STRING, allowNull: false },
    address: { type: DataTypes.TEXT, allowNull: true },
  },
  { sequelize, modelName: 'Supplier', tableName: 'suppliers', timestamps: true }
);

// Supplier & Medicine
Supplier.hasMany(Medicine, { foreignKey: 'supplierId', as: 'medicines' });
Medicine.belongsTo(Supplier, { foreignKey: 'supplierId', as: 'supplier' });

// Address & Order
Address.hasMany(Order, { foreignKey: 'shippingAddressId', as: 'orders' });
Order.belongsTo(Address, { foreignKey: 'shippingAddressId', as: 'shippingAddress' });

// Coupon & Order
Coupon.hasMany(Order, { foreignKey: 'couponId', as: 'orders' });
Order.belongsTo(Coupon, { foreignKey: 'couponId', as: 'coupon' });

// Order & OrderItem
Order.hasMany(OrderItem, { foreignKey: 'orderId', as: 'items' });
OrderItem.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });

// Medicine & OrderItem
Medicine.hasMany(OrderItem, { foreignKey: 'medicineId', as: 'orderItems' });
OrderItem.belongsTo(Medicine, { foreignKey: 'medicineId', as: 'medicine' });

// Order & Payment
Order.hasMany(Payment, { foreignKey: 'orderId', as: 'payments' });
Payment.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });

// User & Review
User.hasMany(Review, { foreignKey: 'userId', as: 'reviews' });
Review.belongsTo(User, { foreignKey: 'userId', as: 'user' });

// Medicine & Review
Medicine.hasMany(Review, { foreignKey: 'medicineId', as: 'reviews' });
Review.belongsTo(Medicine, { foreignKey: 'medicineId', as: 'medicine' });

// User & Blog
User.hasMany(Blog, { foreignKey: 'authorId', as: 'blogs' });
Blog.belongsTo(User, { foreignKey: 'authorId', as: 'author' });

// User & Appointment
User.hasMany(Appointment, { foreignKey: 'userId', as: 'appointments' });
Appointment.belongsTo(User, { foreignKey: 'userId', as: 'user' });

// Doctor & Appointment
Doctor.hasMany(Appointment, { foreignKey: 'doctorId', as: 'appointments' });
Appointment.belongsTo(Doctor, { foreignKey: 'doctorId', as: 'doctor' });

// ----------------------------------------------------
// NEW: SUPPORT TICKET
// ----------------------------------------------------
export interface SupportTicketAttributes {
  id: number;
  userId?: number;
  name: string;
  email: string;
  phone: string;
  issueType: string;
  orderId?: string;
  message: string;
  status: string; // 'Open' | 'In Progress' | 'Resolved'
}
export class SupportTicket extends Model<SupportTicketAttributes, Optional<SupportTicketAttributes, 'id' | 'userId' | 'orderId' | 'status'>> implements SupportTicketAttributes {
  declare id: number;
  declare userId?: number;
  declare name: string;
  declare email: string;
  declare phone: string;
  declare issueType: string;
  declare orderId?: string;
  declare message: string;
  declare status: string;
}
SupportTicket.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: true },
    name: { type: DataTypes.STRING, allowNull: false },
    email: { type: DataTypes.STRING, allowNull: false },
    phone: { type: DataTypes.STRING, allowNull: false },
    issueType: { type: DataTypes.STRING, allowNull: false },
    orderId: { type: DataTypes.STRING, allowNull: true },
    message: { type: DataTypes.TEXT, allowNull: false },
    status: { type: DataTypes.STRING, defaultValue: 'Open' },
  },
  { sequelize, modelName: 'SupportTicket', tableName: 'support_tickets', timestamps: true }
);

// User & SupportTicket
User.hasMany(SupportTicket, { foreignKey: 'userId', as: 'supportTickets' });
SupportTicket.belongsTo(User, { foreignKey: 'userId', as: 'user' });

// User & Notification
User.hasMany(Notification, { foreignKey: 'userId', as: 'notifications' });
Notification.belongsTo(User, { foreignKey: 'userId', as: 'user' });

// ----------------------------------------------------
// NEW: DATA DELETION REQUEST
// ----------------------------------------------------
export interface DataDeletionRequestAttributes {
  id: number;
  email: string;
  reason: string;
  status: string; // 'Pending' | 'Processed' | 'Rejected'
  userId?: number;
}
export class DataDeletionRequest extends Model<DataDeletionRequestAttributes, Optional<DataDeletionRequestAttributes, 'id' | 'status' | 'userId'>> implements DataDeletionRequestAttributes {
  declare id: number;
  declare email: string;
  declare reason: string;
  declare status: string;
  declare userId?: number;
}
DataDeletionRequest.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    email: { type: DataTypes.STRING, allowNull: false },
    reason: { type: DataTypes.TEXT, allowNull: false },
    status: { type: DataTypes.STRING, defaultValue: 'Pending' },
    userId: { type: DataTypes.INTEGER, allowNull: true },
  },
  { sequelize, modelName: 'DataDeletionRequest', tableName: 'data_deletion_requests', timestamps: true }
);

// User & DataDeletionRequest
User.hasMany(DataDeletionRequest, { foreignKey: 'userId', as: 'dataDeletionRequests' });
DataDeletionRequest.belongsTo(User, { foreignKey: 'userId', as: 'user' });

// ----------------------------------------------------
// PRESCRIPTION
// ----------------------------------------------------
export interface PrescriptionAttributes {
  id: number;
  userId: number;
  fileUrl: string;
  status: string; // 'Processing', 'Pending', 'Approved', 'Rejected'
  pharmacistNotes?: string;
}
export class Prescription extends Model<PrescriptionAttributes, Optional<PrescriptionAttributes, 'id' | 'status'>> implements PrescriptionAttributes {
  declare id: number;
  declare userId: number;
  declare fileUrl: string;
  declare status: string;
  declare pharmacistNotes?: string;
}
Prescription.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    fileUrl: { type: DataTypes.STRING, allowNull: false },
    status: { type: DataTypes.STRING, defaultValue: 'Processing' },
    pharmacistNotes: { type: DataTypes.TEXT, allowNull: true }
  },
  { sequelize, modelName: 'Prescription', tableName: 'prescriptions' }
);

// ----------------------------------------------------
// EXTRACTED MEDICINE
// ----------------------------------------------------
export interface ExtractedMedicineAttributes {
  id: number;
  prescriptionId: number;
  medicineName: string;
  strength?: string;
  dosage?: string;
  duration?: string;
  quantity?: number;
  confidence?: number;
}


export class ExtractedMedicine extends Model<ExtractedMedicineAttributes, Optional<ExtractedMedicineAttributes, 'id'>> implements ExtractedMedicineAttributes {
  declare id: number;
  declare prescriptionId: number;
  declare medicineName: string;
  declare strength?: string;
  declare dosage?: string;
  declare duration?: string;
  declare quantity?: number;
  declare confidence?: number;
}
ExtractedMedicine.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    prescriptionId: { type: DataTypes.INTEGER, allowNull: false },
    medicineName: { type: DataTypes.STRING, allowNull: false },
    strength: { type: DataTypes.STRING, allowNull: true },
    dosage: { type: DataTypes.STRING, allowNull: true },
    duration: { type: DataTypes.STRING, allowNull: true },
    quantity: { type: DataTypes.INTEGER, allowNull: true },
    confidence: { type: DataTypes.FLOAT, allowNull: true }
  },
  { sequelize, modelName: 'ExtractedMedicine', tableName: 'extracted_medicines', timestamps: false }
);

// ----------------------------------------------------
// MATCHED PRODUCT
// ----------------------------------------------------
export interface MatchedProductAttributes {
  id: number;
  prescriptionId: number;
  extractedMedicineId: number;
  productId?: number;
  matchType: string; // 'Exact', 'Similar', 'None'
  confidence?: number;
}
export class MatchedProduct extends Model<MatchedProductAttributes, Optional<MatchedProductAttributes, 'id'>> implements MatchedProductAttributes {
  declare id: number;
  declare prescriptionId: number;
  declare extractedMedicineId: number;
  declare productId?: number;
  declare matchType: string;
  declare confidence?: number;
}
MatchedProduct.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    prescriptionId: { type: DataTypes.INTEGER, allowNull: false },
    extractedMedicineId: { type: DataTypes.INTEGER, allowNull: false },
    productId: { type: DataTypes.INTEGER, allowNull: true },
    matchType: { type: DataTypes.STRING, allowNull: false },
    confidence: { type: DataTypes.FLOAT, allowNull: true }
  },
  { sequelize, modelName: 'MatchedProduct', tableName: 'matched_products', timestamps: false }
);

// ----------------------------------------------------
// 23. DRAFT CART
// ----------------------------------------------------
export interface DraftCartAttributes {
  id: number;
  userId: number;
  prescriptionId: number;
  status: string; // 'draft', 'approved', 'converted', 'rejected'
}
export class DraftCart extends Model<DraftCartAttributes, Optional<DraftCartAttributes, 'id' | 'status'>> implements DraftCartAttributes {
  declare id: number;
  declare userId: number;
  declare prescriptionId: number;
  declare status: string;
}
DraftCart.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    prescriptionId: { type: DataTypes.INTEGER, allowNull: false },
    status: { type: DataTypes.STRING, defaultValue: 'draft' }
  },
  { sequelize, modelName: 'DraftCart', tableName: 'draft_carts', timestamps: true }
);

// ----------------------------------------------------
// 24. DRAFT CART ITEM
// ----------------------------------------------------
export interface DraftCartItemAttributes {
  id: number;
  draftCartId: number;
  medicineId: number;
  quantity: number;
  price: number;
  type: string; // 'exact', 'alternative'
}
export class DraftCartItem extends Model<DraftCartItemAttributes, Optional<DraftCartItemAttributes, 'id' | 'type'>> implements DraftCartItemAttributes {
  declare id: number;
  declare draftCartId: number;
  declare medicineId: number;
  declare quantity: number;
  declare price: number;
  declare type: string;
}
DraftCartItem.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    draftCartId: { type: DataTypes.INTEGER, allowNull: false },
    medicineId: { type: DataTypes.INTEGER, allowNull: false },
    quantity: { type: DataTypes.INTEGER, allowNull: false },
    price: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    type: { type: DataTypes.STRING, defaultValue: 'exact' }
  },
  { sequelize, modelName: 'DraftCartItem', tableName: 'draft_cart_items', timestamps: true }
);

// ----------------------------------------------------
// 25. AUDIT LOG
// ----------------------------------------------------
export interface AuditLogAttributes {
  id: number;
  adminId: number;
  prescriptionId: number;
  action: string;
  details: string; // JSON string
}
export class AuditLog extends Model<AuditLogAttributes, Optional<AuditLogAttributes, 'id'>> implements AuditLogAttributes {
  declare id: number;
  declare adminId: number;
  declare prescriptionId: number;
  declare action: string;
  declare details: string;
}
AuditLog.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    adminId: { type: DataTypes.INTEGER, allowNull: false },
    prescriptionId: { type: DataTypes.INTEGER, allowNull: false },
    action: { type: DataTypes.STRING, allowNull: false },
    details: { type: DataTypes.TEXT, allowNull: false }
  },
  { sequelize, modelName: 'AuditLog', tableName: 'audit_logs', timestamps: true }
);

// ----------------------------------------------------
// 26. USER ACTIVITY (ANALYTICS)
// ----------------------------------------------------
export interface UserActivityAttributes {
  id: number;
  userId?: number;
  sessionId: string;
  action: string;
  path: string;
  details?: string;
  userAgent?: string;
  ipAddress?: string;
  deviceType?: string;
  screenResolution?: string;
  language?: string;
  timezone?: string;
  referrer?: string;
}
export class UserActivity extends Model<UserActivityAttributes, Optional<UserActivityAttributes, 'id'>> implements UserActivityAttributes {
  declare id: number;
  declare userId?: number;
  declare sessionId: string;
  declare action: string;
  declare path: string;
  declare details?: string;
  declare userAgent?: string;
  declare ipAddress?: string;
  declare deviceType?: string;
  declare screenResolution?: string;
  declare language?: string;
  declare timezone?: string;
  declare referrer?: string;
}
UserActivity.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: true },
    sessionId: { type: DataTypes.STRING, allowNull: false },
    action: { type: DataTypes.STRING, allowNull: false },
    path: { type: DataTypes.STRING, allowNull: false },
    details: { type: DataTypes.TEXT, allowNull: true },
    userAgent: { type: DataTypes.STRING, allowNull: true },
    ipAddress: { type: DataTypes.STRING, allowNull: true },
    deviceType: { type: DataTypes.STRING, allowNull: true },
    screenResolution: { type: DataTypes.STRING, allowNull: true },
    language: { type: DataTypes.STRING, allowNull: true },
    timezone: { type: DataTypes.STRING, allowNull: true },
    referrer: { type: DataTypes.STRING, allowNull: true }
  },
  { sequelize, modelName: 'UserActivity', tableName: 'user_activities', timestamps: true }
);

// ----------------------------------------------------
// 27. REWARD TRANSACTION
// ----------------------------------------------------
export interface RewardTransactionAttributes {
  id: number;
  userId: number;
  points: number;
  type: 'Earned' | 'Redeemed' | 'Refund' | 'Bonus';
  description: string;
  createdAt?: Date;
  updatedAt?: Date;
}
export class RewardTransaction extends Model<RewardTransactionAttributes, Optional<RewardTransactionAttributes, 'id'>> implements RewardTransactionAttributes {
  declare id: number;
  declare userId: number;
  declare points: number;
  declare type: 'Earned' | 'Redeemed' | 'Refund' | 'Bonus';
  declare description: string;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}
RewardTransaction.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    points: { type: DataTypes.INTEGER, allowNull: false },
    type: { type: DataTypes.STRING, allowNull: false },
    description: { type: DataTypes.STRING, allowNull: false }
  },
  { sequelize, modelName: 'RewardTransaction', tableName: 'reward_transactions', timestamps: true }
);

// Relations
Prescription.belongsTo(User, { foreignKey: 'userId', as: 'user' });
User.hasMany(Prescription, { foreignKey: 'userId', as: 'prescriptions' });

RewardTransaction.belongsTo(User, { foreignKey: 'userId', as: 'user' });
User.hasMany(RewardTransaction, { foreignKey: 'userId', as: 'rewardTransactions' });

UserActivity.belongsTo(User, { foreignKey: 'userId', as: 'user' });
User.hasMany(UserActivity, { foreignKey: 'userId', as: 'activities' });

// Appointments
Appointment.belongsTo(User, { foreignKey: 'userId', as: 'patient' });
User.hasMany(Appointment, { foreignKey: 'userId', as: 'patientAppointments' });
Appointment.belongsTo(Doctor, { foreignKey: 'doctorId', as: 'consultingDoctor' });
Doctor.hasMany(Appointment, { foreignKey: 'doctorId', as: 'doctorAppointments' });

// Prescription & Order
Prescription.hasMany(Order, { foreignKey: 'prescriptionId', as: 'orders' });
Order.belongsTo(Prescription, { foreignKey: 'prescriptionId', as: 'prescription' });

DraftCart.belongsTo(Prescription, { foreignKey: 'prescriptionId', as: 'prescription' });
Prescription.hasOne(DraftCart, { foreignKey: 'prescriptionId', as: 'draftCart' });
DraftCart.belongsTo(User, { foreignKey: 'userId', as: 'user' });
DraftCart.hasMany(DraftCartItem, { foreignKey: 'draftCartId', as: 'items' });
DraftCartItem.belongsTo(DraftCart, { foreignKey: 'draftCartId', as: 'draftCart' });
Medicine.hasMany(DraftCartItem, { foreignKey: 'medicineId', as: 'draftCartItems', onDelete: 'CASCADE' });
DraftCartItem.belongsTo(Medicine, { foreignKey: 'medicineId', as: 'medicine', onDelete: 'CASCADE' });

ExtractedMedicine.belongsTo(Prescription, { foreignKey: 'prescriptionId', as: 'prescription' });
Prescription.hasMany(ExtractedMedicine, { foreignKey: 'prescriptionId', as: 'extractedMedicines' });

MatchedProduct.belongsTo(Prescription, { foreignKey: 'prescriptionId', as: 'prescription' });
Prescription.hasMany(MatchedProduct, { foreignKey: 'prescriptionId', as: 'matchedProducts' });

MatchedProduct.belongsTo(ExtractedMedicine, { foreignKey: 'extractedMedicineId', as: 'extractedMedicine' });
ExtractedMedicine.hasOne(MatchedProduct, { foreignKey: 'extractedMedicineId', as: 'matchedProduct' });

MatchedProduct.belongsTo(Medicine, { foreignKey: 'productId', as: 'product', onDelete: 'CASCADE' });
Medicine.hasMany(MatchedProduct, { foreignKey: 'productId', as: 'matchedIn', onDelete: 'CASCADE' });


// ----------------------------------------------------
// 21. FAQ
// ----------------------------------------------------
export interface FaqAttributes {
  id: number;
  question: string;
  answer: string;
  isActive: boolean;
  displayOrder: number;
}
export class Faq extends Model<FaqAttributes, Optional<FaqAttributes, 'id' | 'isActive' | 'displayOrder'>> implements FaqAttributes {
  declare id: number;
  declare question: string;
  declare answer: string;
  declare isActive: boolean;
  declare displayOrder: number;
}
Faq.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    question: { type: DataTypes.STRING, allowNull: false },
    answer: { type: DataTypes.TEXT, allowNull: false },
    isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
    displayOrder: { type: DataTypes.INTEGER, defaultValue: 0 },
  },
  { sequelize, modelName: 'Faq', tableName: 'faqs', timestamps: true }
);

// ----------------------------------------------------
// 22. MobileAuthUser
// ----------------------------------------------------
export interface MobileAuthUserAttributes {
  id: number;
  userId?: number;
  userType: 'customer' | 'admin';
  refreshToken?: string;
  refreshTokenExpires?: Date;
  pushToken?: string;
  pushTokenPlatform?: 'ios' | 'android' | 'web';
  pushTokenUpdatedAt?: Date;
  deviceId?: string;
  deviceName?: string;
  devicePlatform?: 'ios' | 'android' | 'web';
  osVersion?: string;
  appVersion?: string;
  isActive?: boolean;
  lastLogin?: Date;
  loggedOutAt?: Date;
}
export class MobileAuthUser extends Model<MobileAuthUserAttributes, Optional<MobileAuthUserAttributes, 'id' | 'isActive'>> implements MobileAuthUserAttributes {
  declare id: number;
  declare userId?: number;
  declare userType: 'customer' | 'admin';
  declare refreshToken?: string;
  declare refreshTokenExpires?: Date;
  declare pushToken?: string;
  declare pushTokenPlatform?: 'ios' | 'android' | 'web';
  declare pushTokenUpdatedAt?: Date;
  declare deviceId?: string;
  declare deviceName?: string;
  declare devicePlatform?: 'ios' | 'android' | 'web';
  declare osVersion?: string;
  declare appVersion?: string;
  declare isActive?: boolean;
  declare lastLogin?: Date;
  declare loggedOutAt?: Date;
}
MobileAuthUser.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: true, field: 'user_id' },
    userType: { type: DataTypes.ENUM('customer', 'admin'), allowNull: false, field: 'user_type' },
    refreshToken: { type: DataTypes.STRING(512), allowNull: true, field: 'refresh_token' },
    refreshTokenExpires: { type: DataTypes.DATE, allowNull: true, field: 'refresh_token_expires' },
    pushToken: { type: DataTypes.TEXT, allowNull: true, field: 'push_token' },
    pushTokenPlatform: { type: DataTypes.ENUM('ios', 'android', 'web'), allowNull: true, field: 'push_token_platform' },
    pushTokenUpdatedAt: { type: DataTypes.DATE, allowNull: true, field: 'push_token_updated_at' },
    deviceId: { type: DataTypes.STRING(255), allowNull: true, field: 'device_id' },
    deviceName: { type: DataTypes.STRING(255), allowNull: true, field: 'device_name' },
    devicePlatform: { type: DataTypes.ENUM('ios', 'android', 'web'), allowNull: true, field: 'device_platform' },
    osVersion: { type: DataTypes.STRING(50), allowNull: true, field: 'os_version' },
    appVersion: { type: DataTypes.STRING(50), allowNull: true, field: 'app_version' },
    isActive: { type: DataTypes.BOOLEAN, defaultValue: true, field: 'is_active' },
    lastLogin: { type: DataTypes.DATE, allowNull: true, field: 'last_login' },
    loggedOutAt: { type: DataTypes.DATE, allowNull: true, field: 'logged_out_at' },
  },
  { sequelize, modelName: 'MobileAuthUser', tableName: 'mobile_auth_users', timestamps: true, underscored: true }
);

MobileAuthUser.belongsTo(User, { foreignKey: 'userId', as: 'user' });
User.hasMany(MobileAuthUser, { foreignKey: 'userId', as: 'mobileDevices' });

// ----------------------------------------------------
// NEW: TESTIMONIAL
// ----------------------------------------------------
export interface TestimonialAttributes {
  id: number;
  authorName: string;
  rating: number;
  text: string;
  relativeTime?: string;
  profileImage?: string;
  isActive: boolean;
}
export class Testimonial extends Model<TestimonialAttributes, Optional<TestimonialAttributes, 'id' | 'relativeTime' | 'profileImage' | 'isActive'>> implements TestimonialAttributes {
  declare id: number;
  declare authorName: string;
  declare rating: number;
  declare text: string;
  declare relativeTime?: string;
  declare profileImage?: string;
  declare isActive: boolean;
}
Testimonial.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    authorName: { type: DataTypes.STRING, allowNull: false },
    rating: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 5 },
    text: { type: DataTypes.TEXT, allowNull: false },
    relativeTime: { type: DataTypes.STRING, allowNull: true },
    profileImage: { type: DataTypes.STRING, allowNull: true },
    isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
  },
  { sequelize, modelName: 'Testimonial', tableName: 'testimonials', timestamps: true }
);

// ----------------------------------------------------
// 28. PARTNER APPLICATION
// ----------------------------------------------------
export type PartnerApplicationStatus = 'Pending' | 'Under Review' | 'Approved' | 'Rejected';

export interface PartnerApplicationAttributes {
  id: number;
  applicationCode?: string | null;
  name: string;
  companyName?: string | null;
  phone: string;
  email: string;
  location: string;
  partnershipInterest: string;
  businessDetails: string;
  status: PartnerApplicationStatus;
  adminNotes?: string | null;
  reviewedById?: number | null;
  reviewedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export class PartnerApplication
  extends Model<
    PartnerApplicationAttributes,
    Optional<
      PartnerApplicationAttributes,
      'id' | 'applicationCode' | 'companyName' | 'status' | 'adminNotes' | 'reviewedById' | 'reviewedAt' | 'createdAt' | 'updatedAt'
    >
  >
  implements PartnerApplicationAttributes
{
  declare id: number;
  declare applicationCode?: string | null;
  declare name: string;
  declare companyName?: string | null;
  declare phone: string;
  declare email: string;
  declare location: string;
  declare partnershipInterest: string;
  declare businessDetails: string;
  declare status: PartnerApplicationStatus;
  declare adminNotes?: string | null;
  declare reviewedById?: number | null;
  declare reviewedAt?: Date | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

PartnerApplication.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    applicationCode: { type: DataTypes.STRING, allowNull: true },
    name: { type: DataTypes.STRING, allowNull: false },
    companyName: { type: DataTypes.STRING, allowNull: true },
    phone: { type: DataTypes.STRING, allowNull: false },
    email: { type: DataTypes.STRING, allowNull: false },
    location: { type: DataTypes.STRING, allowNull: false },
    partnershipInterest: { type: DataTypes.STRING, allowNull: false },
    businessDetails: { type: DataTypes.TEXT, allowNull: false },
    status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'Pending' },
    adminNotes: { type: DataTypes.TEXT, allowNull: true },
    reviewedById: { type: DataTypes.INTEGER, allowNull: true },
    reviewedAt: { type: DataTypes.DATE, allowNull: true },
  },
  { sequelize, modelName: 'PartnerApplication', tableName: 'partner_applications', timestamps: true }
);

PartnerApplication.belongsTo(User, { foreignKey: 'reviewedById', as: 'reviewer' });
User.hasMany(PartnerApplication, { foreignKey: 'reviewedById', as: 'reviewedPartnerApplications' });

DoseboxTokenTransaction.belongsTo(User, { foreignKey: 'userId', as: 'user' });
User.hasMany(DoseboxTokenTransaction, { foreignKey: 'userId', as: 'tokenTransactions' });

// ----------------------------------------------------
export default {
  sequelize,
  Role,
  User,
  Address,
  Category,
  Brand,
  Medicine,
  Inventory,
  Order,
  OrderItem,
  Payment,
  Coupon,
  Review,
  Blog,
  Doctor,
  Appointment,
  Notification,
  Setting,
  Banner,
  PageMeta,
  Prescription,
  ExtractedMedicine,
  MatchedProduct,
  DraftCart,
  DraftCartItem,
  AuditLog,
  Supplier,
  UserActivity,
  Faq,
  MobileAuthUser,
  DoseboxTokenTransaction,
  SupportTicket,
  DataDeletionRequest,
  Testimonial,
  PartnerApplication
};
