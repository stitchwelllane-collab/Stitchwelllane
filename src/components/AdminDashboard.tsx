import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  Package,
  ShoppingBag,
  DollarSign,
  Tag,
  AlertTriangle,
  Plus,
  Trash2,
  Edit2,
  Check,
  ExternalLink,
  MessageSquare,
  Lock,
  Unlock,
  RefreshCw,
  Truck,
  X,
  Search,
  Filter,
  Users,
  BarChart3,
  Settings,
  CreditCard,
  Layers,
  Eye,
  LogOut,
  ArrowLeft,
  CheckCircle2,
  Clock,
  SlidersHorizontal,
  Menu,
  ChevronDown,
  ArrowUpRight,
  TrendingUp,
  Percent,
  FileText,
  Download,
  Key,
  Copy,
  RotateCcw,
  CheckCheck,
  AlertCircle,
  Shield,
  Power,
  QrCode,
  Store,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import ProductEditor from './ProductEditor';
import { BRAND_CONFIG } from '../data/brandConfig';
import { CATEGORIES as CENTRAL_CATEGORIES, getCategoryLabel, getProductCategories, productMatchesCategory } from '../data/categories';
import { matchesAdminProductSearch } from '../utils/skuUtils';
import {
  Product,
  Order,
  Coupon,
  ContactMessage,
  ProductVariantSize,
  RazorpayPublicConfig,
  PaymentRecord,
  PaymentRefund,
  Supplier,
  PurchaseBatch,
  StockMovement,
  StockMovementType,
  BusinessSettings,
} from '../types';
import { BrandLogo } from './BrandLogo';
import {
  formatISTDateTime,
  getCouponStatus,
  getISTDateTimeInputValue,
  validateCouponSchedule,
} from '../utils/couponUtils';
import { InvoiceModal } from './InvoiceModal';
import { ProductFinderTab } from './admin/ProductFinderTab';
import { SuppliersTab } from './admin/SuppliersTab';
import { ReportsTab } from './admin/ReportsTab';
import { BarcodeModal } from './admin/BarcodeModal';
import { RecategoriseTab } from './admin/RecategoriseTab';
import { BusinessDetailsCard } from './admin/BusinessDetailsCard';
import { OrderDetailModal } from './admin/OrderDetailModal';
import { SaleAdManagerTab } from './admin/SaleAdManagerTab';
import { Megaphone } from 'lucide-react';

export type AdminTab =
  | 'overview'
  | 'finder'
  | 'products'
  | 'recategorise'
  | 'add_product'
  | 'suppliers'
  | 'pricing'
  | 'inventory'
  | 'orders'
  | 'payments'
  | 'customers'
  | 'coupons'
  | 'sale_ads'
  | 'inquiries'
  | 'reports'
  | 'analytics'
  | 'settings';

interface CustomerProfile {
  name: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  totalOrders: number;
  totalSpent: number;
  lastOrderDate: string;
  isSubscriber: boolean;
}

interface DashboardStats {
  totalOrders: number;
  paidOrdersCount?: number;
  pendingOrdersCount?: number;
  totalRevenue: number;
  avgOrderValue: number;
  totalProducts: number;
  lowStockCount: number;
  lowStockProducts: any[];
  recentOrders: Order[];
  totalCustomers?: number;
  totalSubscribers?: number;
  pendingInquiries?: number;
  topSelling?: { product: Product; unitsSold: number; revenue: number }[];
  salesByDay?: { date: string; revenue: number; orders: number }[];
}

export const AdminDashboard: React.FC = () => {
  const { products, refreshProducts, coupons, refreshCoupons, saleAds, refreshSaleAds, navigate } = useShop();

  // Admin Auth State
  const [adminToken, setAdminToken] = useState<string>(() => {
    try {
      return sessionStorage.getItem('swl_admin_token') || '';
    } catch {
      return '';
    }
  });
  // Auth guard: verify token on mount; redirect to login if invalid
  const [authChecking, setAuthChecking] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  // Layout State
  const [adminTab, setAdminTab] = useState<AdminTab>('overview');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Data States
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [inquiries, setInquiries] = useState<ContactMessage[]>([]);
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [loading, setLoading] = useState(false);

  // Filters & Search
  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState('all');
  const [productStockFilter, setProductStockFilter] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>('all');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [bulkTargetCategory, setBulkTargetCategory] = useState<Product['category']>('saree');
  const [bulkUpdatingCategory, setBulkUpdatingCategory] = useState(false);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');

  // Edit / Add Product State
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isEditingMode, setIsEditingMode] = useState(false);

  // Form fields for Add/Edit Product
  const [formName, setFormName] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formSku, setFormSku] = useState('');
  const [formCategory, setFormCategory] = useState<any>('shirts');
  const [formGender, setFormGender] = useState<any>('men');
  const [formOccasion, setFormOccasion] = useState<any>('casual');
  const [formPrice, setFormPrice] = useState('2099');
  const [formOriginalPrice, setFormOriginalPrice] = useState('2099');
  const [formDescription, setFormDescription] = useState('');
  const [formFabric, setFormFabric] = useState('Heavy Fendi Crush with Embroidery Sequence Work');
  const [formMaterial, setFormMaterial] = useState('Heavy Fendi Crush & Micro Cotton');
  const [formCare, setFormCare] = useState('Specialist dry clean only; low steam on reverse.');
  const [formImage, setFormImage] = useState('/images/products/pd1177/pd1177-main.jpg');
  const [formIsNewArrival, setFormIsNewArrival] = useState(true);
  const [formIsBestSeller, setFormIsBestSeller] = useState(false);
  const [formIsFeatured, setFormIsFeatured] = useState(true);

  // Sizes breakdown
  const [stockXS, setStockXS] = useState(5);
  const [stockS, setStockS] = useState(12);
  const [stockM, setStockM] = useState(15);
  const [stockL, setStockL] = useState(10);
  const [stockXL, setStockXL] = useState(6);
  const [stockXXL, setStockXXL] = useState(3);

  // Quick Stock Adjustment Modal State
  const [quickStockProduct, setQuickStockProduct] = useState<Product | null>(null);
  const [quickStockValues, setQuickStockValues] = useState<{ [size: string]: number }>({});

  // Order Fulfillment Modal State
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [orderStatusVal, setOrderStatusVal] = useState('Confirmed');
  const [courierNameVal, setCourierNameVal] = useState('Delhivery Express');
  const [trackingNumberVal, setTrackingNumberVal] = useState('');
  const [orderServiceTypeVal, setOrderServiceTypeVal] = useState<'Normal' | 'Express'>('Normal');
  const [packageWeightVal, setPackageWeightVal] = useState('');
  const [paymentStatusVal, setPaymentStatusVal] = useState('pending');

  // Admin Invoice / Label / Both Modal, Order Detail Modal & Business Settings State
  const [selectedAdminInvoiceOrder, setSelectedAdminInvoiceOrder] = useState<Order | null>(null);
  const [selectedAdminDocMode, setSelectedAdminDocMode] = useState<'invoice' | 'label' | 'both'>('both');
  const [detailOrder, setDetailOrder] = useState<Order | null>(null);
  const [businessSettings, setBusinessSettings] = useState<BusinessSettings | null>(null);
  const [adminDownloadingPdfId, setAdminDownloadingPdfId] = useState<string | null>(null);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [bulkPdfLoading, setBulkPdfLoading] = useState<string | null>(null);

  // Coupon Creation Modal State (IST Asia/Kolkata scheduling)
  const [showAddCoupon, setShowAddCoupon] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [couponType, setCouponType] = useState<'percentage' | 'fixed'>('percentage');
  const [couponVal, setCouponVal] = useState('15');
  const [couponMinOrder, setCouponMinOrder] = useState('2499');
  const [couponStartDate, setCouponStartDate] = useState(() => getISTDateTimeInputValue(0));
  const [couponExpiryDate, setCouponExpiryDate] = useState(() => getISTDateTimeInputValue(7 * 24 * 60));
  const [couponDesc, setCouponDesc] = useState('');
  const [couponFormError, setCouponFormError] = useState('');
  const [couponSaving, setCouponSaving] = useState(false);
  const [couponTogglingCode, setCouponTogglingCode] = useState<string | null>(null);
  const [couponNowMs, setCouponNowMs] = useState(() => Date.now());

  // Re-evaluate coupon statuses every 30s so Scheduled -> Active -> Expired updates live without relogin
  useEffect(() => {
    const timer = setInterval(() => setCouponNowMs(Date.now()), 30 * 1000);
    return () => clearInterval(timer);
  }, []);

  const openCreateCouponModal = () => {
    setCouponFormError('');
    setCouponStartDate(getISTDateTimeInputValue(0));
    setCouponExpiryDate(getISTDateTimeInputValue(7 * 24 * 60));
    setShowAddCoupon(true);
  };

  // Razorpay Gateway Settings State
  const [rzpConfig, setRzpConfig] = useState<(RazorpayPublicConfig & { webhookUrl?: string }) | null>(null);
  const [rzpKeyIdInput, setRzpKeyIdInput] = useState('');
  const [rzpKeySecretInput, setRzpKeySecretInput] = useState('');
  const [rzpWebhookSecretInput, setRzpWebhookSecretInput] = useState('');
  const [rzpModeInput, setRzpModeInput] = useState<'test' | 'live'>('test');
  const [rzpEnabledInput, setRzpEnabledInput] = useState(true);
  const [rzpSaving, setRzpSaving] = useState(false);
  const [rzpTesting, setRzpTesting] = useState(false);
  const [rzpTestResult, setRzpTestResult] = useState<{ success: boolean; message?: string; error?: string; details?: any } | null>(null);
  const [rzpCopiedWebhook, setRzpCopiedWebhook] = useState(false);
  const [showKeySecret, setShowKeySecret] = useState(false);
  const [showWebhookSecret, setShowWebhookSecret] = useState(false);

  // Payment Management & Refunds State
  const [paymentsList, setPaymentsList] = useState<PaymentRecord[]>([]);
  const [paymentsMetrics, setPaymentsMetrics] = useState<{
    totalVolume: number;
    totalRefunded: number;
    totalTransactions: number;
    capturedCount: number;
    pendingCount: number;
    failedCount: number;
    refundedCount: number;
  } | null>(null);
  const [paymentSearchQuery, setPaymentSearchQuery] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'all' | 'captured' | 'pending' | 'failed' | 'refunded'>('all');
  const [paymentSubTab, setPaymentSubTab] = useState<'settings' | 'transactions'>('settings');
  const [selectedPaymentDetail, setSelectedPaymentDetail] = useState<{ payment: PaymentRecord; order?: Order } | null>(null);
  const [loadingPaymentDetail, setLoadingPaymentDetail] = useState(false);

  // Refund Modal State
  const [refundModalPayment, setRefundModalPayment] = useState<PaymentRecord | null>(null);
  const [refundAmountInput, setRefundAmountInput] = useState('');
  const [refundReasonInput, setRefundReasonInput] = useState('Customer Return / Sizing Exchange');
  const [refundProcessing, setRefundProcessing] = useState(false);

  // Personal Product Code, Suppliers, Batches, Inventory Ledger & Reports State
  const [adminProducts, setAdminProducts] = useState<Product[]>([]);
  const [suppliersList, setSuppliersList] = useState<Supplier[]>([]);
  const [batchesList, setBatchesList] = useState<PurchaseBatch[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [inventorySubTab, setInventorySubTab] = useState<'stock' | 'batches' | 'ledger'>('stock');
  const [inventoryAlertFilter, setInventoryAlertFilter] = useState<'all' | 'low' | 'out'>('all');
  const [inventorySearch, setInventorySearch] = useState('');
  const [movementModalProduct, setMovementModalProduct] = useState<Product | null>(null);
  const [movementForm, setMovementForm] = useState<{
    type: StockMovementType;
    quantity: string;
    size: string;
    reason: string;
  }>({ type: 'stock_in', quantity: '5', size: '', reason: '' });
  const [movementSaving, setMovementSaving] = useState(false);
  const [barcodeModalProduct, setBarcodeModalProduct] = useState<Product | null>(null);
  const [preselectedBatchProductId, setPreselectedBatchProductId] = useState('');
  const [finderRefreshKey, setFinderRefreshKey] = useState(0);

  // Order Archive / Restore / Permanent Delete State
  const [orderViewMode, setOrderViewMode] = useState<'active' | 'archived'>('active');
  const [archiveTargetOrder, setArchiveTargetOrder] = useState<Order | null>(null);
  const [archiveProcessing, setArchiveProcessing] = useState(false);
  const [permanentDeleteOrder, setPermanentDeleteOrder] = useState<Order | null>(null);
  const [permanentDeleteProcessing, setPermanentDeleteProcessing] = useState(false);
  const [restoringOrderId, setRestoringOrderId] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Validate admin session on mount — redirect to login page if token is missing or invalid
  useEffect(() => {
    const token = adminToken || sessionStorage.getItem('swl_admin_token') || '';
    if (!token) {
      setAuthChecking(false);
      navigate('admin_login');
      return;
    }
    fetch('/api/admin/verify-session', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.valid) {
          setIsAuthenticated(true);
        } else {
          sessionStorage.removeItem('swl_admin_token');
          navigate('admin_login');
        }
      })
      .catch(() => navigate('admin_login'))
      .finally(() => setAuthChecking(false));
  }, []);

  // Load all admin data
  const fetchAdminData = async () => {
    if (!adminToken) return;
    try {
      setLoading(true);
      const headers = { Authorization: `Bearer ${adminToken}` };
      const [resStats, resOrders, resInquiries, resCustomers, resRzpConfig, resPayments, resSuppliers, resBatches, resInv, resBiz, resAdminProducts] = await Promise.all([
        fetch('/api/admin/stats', { headers }).then((r) => (r.ok ? r.json() : null)),
        fetch('/api/orders', { headers }).then((r) => (r.ok ? r.json() : [])),
        fetch('/api/contact', { headers }).then((r) => (r.ok ? r.json() : [])),
        fetch('/api/admin/customers', { headers }).then((r) => (r.ok ? r.json() : [])),
        fetch('/api/admin/razorpay/config', { headers }).then((r) => (r.ok ? r.json() : null)),
        fetch('/api/admin/payments', { headers }).then((r) => (r.ok ? r.json() : null)),
        fetch('/api/admin/suppliers', { headers }).then((r) => (r.ok ? r.json() : [])),
        fetch('/api/admin/batches', { headers }).then((r) => (r.ok ? r.json() : [])),
        fetch('/api/admin/inventory/summary', { headers }).then((r) => (r.ok ? r.json() : null)),
        fetch('/api/admin/business-settings', { headers }).then((r) => (r.ok ? r.json() : null)),
        fetch('/api/admin/products', { headers }).then((r) => (r.ok ? r.json() : [])),
      ]);

      if (resStats && !resStats.error) setStats(resStats);
      if (Array.isArray(resOrders)) setOrders(resOrders);
      if (Array.isArray(resInquiries)) setInquiries(resInquiries);
      if (Array.isArray(resCustomers)) setCustomers(resCustomers);
      if (Array.isArray(resSuppliers)) setSuppliersList(resSuppliers);
      if (Array.isArray(resBatches)) setBatchesList(resBatches);
      if (Array.isArray(resAdminProducts) && resAdminProducts.length > 0) setAdminProducts(resAdminProducts);
      if (resInv && Array.isArray(resInv.movements)) setStockMovements(resInv.movements);
      if (resBiz && !resBiz.error && resBiz.storeName) setBusinessSettings(resBiz);
      setFinderRefreshKey((k) => k + 1);
      await refreshCoupons();

      if (resRzpConfig && !resRzpConfig.error) {
        setRzpConfig(resRzpConfig);
        setRzpKeyIdInput(resRzpConfig.keyId || '');
        setRzpModeInput(resRzpConfig.mode || 'test');
        setRzpEnabledInput(resRzpConfig.enabled !== false);
      }

      if (resPayments && Array.isArray(resPayments.payments)) {
        setPaymentsList(resPayments.payments);
        if (resPayments.metrics) setPaymentsMetrics(resPayments.metrics);
      }
    } catch {
      // Token likely expired — redirect to login
      sessionStorage.removeItem('swl_admin_token');
      navigate('admin_login');
    } finally {
      setLoading(false);
    }
  };

  // Fetch latest Razorpay configuration from server
  const fetchRazorpayConfig = async () => {
    if (!adminToken) return;
    try {
      const res = await fetch('/api/admin/razorpay/config', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setRzpConfig(data);
        setRzpKeyIdInput(data.keyId || '');
        setRzpModeInput(data.mode || 'test');
        setRzpEnabledInput(data.enabled !== false);
      }
    } catch {
      // ignore
    }
  };

  // Fetch payments with active status filter & search query
  const fetchPayments = async (status = paymentStatusFilter, search = paymentSearchQuery) => {
    if (!adminToken) return;
    try {
      const params = new URLSearchParams();
      if (status && status !== 'all') params.set('status', status);
      if (search.trim()) params.set('search', search.trim());
      const res = await fetch(`/api/admin/payments?${params.toString()}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPaymentsList(data.payments || []);
        if (data.metrics) setPaymentsMetrics(data.metrics);
      }
    } catch {
      // ignore
    }
  };

  // Save Razorpay Configuration to server
  const handleSaveRazorpayConfig = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!adminToken) return;
    try {
      setRzpSaving(true);
      const payload: any = {
        enabled: rzpEnabledInput,
        mode: rzpModeInput,
        keyId: rzpKeyIdInput.trim(),
      };
      if (rzpKeySecretInput.trim()) {
        payload.keySecret = rzpKeySecretInput.trim();
      }
      if (rzpWebhookSecretInput.trim()) {
        payload.webhookSecret = rzpWebhookSecretInput.trim();
      }

      const res = await fetch('/api/admin/razorpay/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setRzpConfig(data.config);
        // Clear secret inputs immediately — never persist in browser memory or frontend
        setRzpKeySecretInput('');
        setRzpWebhookSecretInput('');
        showToast(data.message || 'Razorpay configuration saved successfully');
      } else {
        showToast(data.error || 'Failed to save configuration');
      }
    } catch {
      showToast('Network error while saving Razorpay configuration');
    } finally {
      setRzpSaving(false);
    }
  };

  // One-click toggle Enable / Disable Razorpay
  const handleToggleEnableRazorpay = async () => {
    if (!adminToken) return;
    const nextState = !rzpConfig?.enabled;
    try {
      setRzpSaving(true);
      const res = await fetch('/api/admin/razorpay/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ enabled: nextState }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setRzpConfig(data.config);
        setRzpEnabledInput(data.config.enabled);
        showToast(nextState ? 'Razorpay online checkout enabled' : 'Razorpay online checkout paused');
      }
    } catch {
      showToast('Failed to toggle Razorpay status');
    } finally {
      setRzpSaving(false);
    }
  };

  // Test Gateway Connection
  const handleTestConnection = async () => {
    if (!adminToken) return;
    try {
      setRzpTesting(true);
      setRzpTestResult(null);
      const res = await fetch('/api/admin/razorpay/test-connection', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json();
      setRzpTestResult(data);
      if (data.success) {
        showToast('Razorpay connection test succeeded');
      } else {
        showToast(data.error || 'Razorpay connection test failed');
      }
    } catch {
      setRzpTestResult({ success: false, message: 'Failed to reach test server endpoint' });
      showToast('Connection test error');
    } finally {
      setRzpTesting(false);
    }
  };

  // Open Payment Details Modal
  const openPaymentDetailModal = async (paymentId: string) => {
    if (!adminToken) return;
    try {
      setLoadingPaymentDetail(true);
      const res = await fetch(`/api/admin/payments/${paymentId}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setSelectedPaymentDetail(data);
      }
    } catch {
      showToast('Failed to load payment details');
    } finally {
      setLoadingPaymentDetail(false);
    }
  };

  // Open Refund Modal for an eligible payment
  const openRefundModal = (payment: PaymentRecord) => {
    const refundable = Math.max(0, payment.amount - (payment.refundedAmount || 0));
    setRefundModalPayment(payment);
    setRefundAmountInput(String(refundable));
    setRefundReasonInput('Customer Return / Sizing Exchange');
  };

  // Process Refund confirmation
  const handleConfirmRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !refundModalPayment) return;
    const amount = Number(refundAmountInput);
    if (isNaN(amount) || amount <= 0) {
      showToast('Please enter a valid refund amount');
      return;
    }

    try {
      setRefundProcessing(true);
      const res = await fetch(`/api/admin/payments/${refundModalPayment.id}/refund`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          amount,
          reason: refundReasonInput.trim(),
          idempotencyKey: `rfnd_req_${refundModalPayment.id}_${Date.now()}`,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        showToast(`Refund of ₹${amount.toLocaleString('en-IN')} processed successfully`);
        setRefundModalPayment(null);
        fetchPayments();
        fetchAdminData();
      } else {
        showToast(data.error || 'Refund failed to process');
      }
    } catch {
      showToast('Network error while processing refund');
    } finally {
      setRefundProcessing(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated && adminToken) {
      fetchAdminData();
    }
  }, [isAuthenticated, adminToken]);

  const handleLogout = () => {
    sessionStorage.removeItem('swl_admin_token');
    setAdminToken('');
    setIsAuthenticated(false);
    showToast('Admin portal session locked');
    navigate('admin_login');
  };

  // Open Product in Edit Mode
  const startEditProduct = (prod: Product) => {
    setEditingProduct(prod);
    setIsEditingMode(true);
    setFormName(prod.name);
    setFormSlug(prod.slug);
    setFormSku(prod.sku);
    setFormCategory(prod.category);
    setFormGender(prod.gender);
    setFormOccasion(prod.occasion);
    setFormPrice(String(prod.price));
    setFormOriginalPrice(String(prod.originalPrice));
    setFormDescription(prod.description);
    setFormFabric(prod.fabricComposition);
    setFormMaterial(prod.material);
    setFormCare(prod.careInstructions ? prod.careInstructions.join('; ') : '');
    setFormImage(prod.images[0] || '/images/products/pd1177/pd1177-main.jpg');
    setFormIsNewArrival(prod.isNewArrival);
    setFormIsBestSeller(prod.isBestSeller);
    setFormIsFeatured(prod.isFeatured);

    // populate sizes
    const findSize = (sName: string) => {
      const found = prod.sizes.find((s) => s.size === sName || s.size.startsWith(sName));
      return found ? found.stock : 0;
    };
    setStockXS(findSize('XS'));
    setStockS(findSize('S') || 10);
    setStockM(findSize('M') || 15);
    setStockL(findSize('L') || 10);
    setStockXL(findSize('XL') || 5);
    setStockXXL(findSize('XXL') || 2);

    setAdminTab('add_product');
  };

  // Reset Add Product Form
  const resetProductForm = () => {
    setEditingProduct(null);
    setIsEditingMode(false);
    setFormName('');
    setFormSlug('');
    setFormSku(`SWL-${Math.floor(1000 + Math.random() * 9000)}`);
    setFormCategory('shirts');
    setFormGender('men');
    setFormOccasion('casual');
    setFormPrice('2099');
    setFormOriginalPrice('2099');
    setFormDescription('');
    setFormFabric('Heavy Fendi Crush with Embroidery Sequence Work');
    setFormMaterial('Heavy Fendi Crush & Micro Cotton');
    setFormCare('Specialist dry clean only; low steam on reverse.');
    setFormImage('/images/products/pd1177/pd1177-main.jpg');
    setFormIsNewArrival(true);
    setFormIsBestSeller(false);
    setFormIsFeatured(true);
    setStockXS(5);
    setStockS(12);
    setStockM(15);
    setStockL(10);
    setStockXL(6);
    setStockXXL(3);
  };

  // Save Product (Create or Update)
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName || !formPrice || !adminToken) return;

    const priceNum = Number(formPrice);
    const origPriceNum = Number(formOriginalPrice) || priceNum;

    const sizesPayload: ProductVariantSize[] = isEditingMode && editingProduct?.sizes?.length
      ? editingProduct.sizes.map((s) => {
          let updatedStock = s.stock;
          if (s.size.startsWith('XS')) updatedStock = Number(stockXS) || 0;
          else if (s.size.startsWith('S') && !s.size.startsWith('XS')) updatedStock = Number(stockS) || 0;
          else if (s.size.startsWith('M')) updatedStock = Number(stockM) || 0;
          else if (s.size.startsWith('L') && !s.size.startsWith('XL')) updatedStock = Number(stockL) || 0;
          else if (s.size.startsWith('XL')) updatedStock = Number(stockXL) || 0;
          else if (s.size.startsWith('XXL')) updatedStock = Number(stockXXL) || 0;
          return { size: s.size, stock: updatedStock };
        })
      : [
          { size: 'M (38)', stock: Number(stockM) || 0 },
          { size: 'L (40)', stock: Number(stockL) || 0 },
          { size: 'XL (42)', stock: Number(stockXL) || 0 },
          { size: 'XXL (44)', stock: Number(stockXXL) || 0 },
        ].filter((s) => s.stock > 0 || isEditingMode);

    const careArray = formCare
      ? formCare.split(';').map((s) => s.trim()).filter(Boolean)
      : ['Dry clean or gentle hand wash in cold water', 'Air dry flat in shade'];

    const payload = {
      name: formName,
      slug: formSlug || formName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      sku: formSku || `SWL-${Math.floor(1000 + Math.random() * 9000)}`,
      category: formCategory,
      gender: formGender,
      occasion: formOccasion,
      price: priceNum,
      originalPrice: origPriceNum,
      images: [formImage],
      description: formDescription || 'Handcrafted garment tailored with enduring natural textiles.',
      fabricComposition: formFabric,
      material: formMaterial,
      careInstructions: careArray,
      sizes: sizesPayload,
      colors: [{ name: 'Atelier Classic', hex: '#D7CCBC', inStock: true }],
      isNewArrival: formIsNewArrival,
      isBestSeller: formIsBestSeller,
      isFeatured: formIsFeatured,
    };

    try {
      const url = isEditingMode && editingProduct ? `/api/products/${editingProduct.id}` : '/api/products';
      const method = isEditingMode ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        showToast(isEditingMode ? 'Product catalog details updated' : 'New garment published to store');
        resetProductForm();
        await refreshProducts();
        await fetchAdminData();
        setAdminTab('products');
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to save product');
      }
    } catch {
      alert('Error communicating with server');
    }
  };

  // Delete Product
  const handleDeleteProduct = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to permanently remove "${name}" from the store catalog?`)) return;
    if (!adminToken) return;

    try {
      const res = await fetch(`/api/products/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        showToast('Garment deleted from catalog');
        await refreshProducts();
        await fetchAdminData();
      }
    } catch {
      alert('Failed to delete product');
    }
  };

  // Bulk Change / Add Category
  const handleBulkChangeCategory = async (mode: 'set' | 'add' = 'set') => {
    if (!adminToken || selectedProductIds.length === 0) return;
    setBulkUpdatingCategory(true);
    try {
      const res = await fetch('/api/admin/products/bulk-category', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ ids: selectedProductIds, category: bulkTargetCategory, mode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to update categories');
      showToast(
        mode === 'add'
          ? `Added ${getCategoryLabel(bulkTargetCategory)} to ${data.updatedCount || selectedProductIds.length} garment(s)`
          : `Updated ${data.updatedCount || selectedProductIds.length} garment(s) primary category to ${getCategoryLabel(bulkTargetCategory)}`
      );
      setSelectedProductIds([]);
      await refreshProducts();
      await fetchAdminData();
    } catch (err: any) {
      alert(err?.message || 'Failed to update categories');
    } finally {
      setBulkUpdatingCategory(false);
    }
  };

  // Open Quick Stock Modal
  const openQuickStock = (p: Product) => {
    setQuickStockProduct(p);
    const map: { [size: string]: number } = {};
    p.sizes.forEach((s) => {
      map[s.size] = s.stock;
    });
    setQuickStockValues(map);
  };

  // Save Quick Stock
  const handleSaveQuickStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickStockProduct || !adminToken) return;

    const updatedSizes = quickStockProduct.sizes.map((s) => ({
      size: s.size,
      stock: quickStockValues[s.size] !== undefined ? quickStockValues[s.size] : s.stock,
    }));

    try {
      const res = await fetch(`/api/products/${quickStockProduct.id}/stock`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ sizes: updatedSizes }),
      });

      if (res.ok) {
        showToast(`Stock levels updated for ${quickStockProduct.name}`);
        setQuickStockProduct(null);
        await refreshProducts();
        await fetchAdminData();
      }
    } catch {
      alert('Failed to update stock');
    }
  };

  // Open Order Fulfillment Modal
  const openOrderFulfillmentModal = (order: Order) => {
    setEditingOrder(order);
    setOrderStatusVal(order.status);
    setCourierNameVal(order.courierName || 'Delhivery Express');
    setTrackingNumberVal(order.trackingNumber || '');
    setOrderServiceTypeVal(order.serviceType || (order.deliveryMethod === 'express' ? 'Express' : 'Normal'));
    setPackageWeightVal(order.packageWeightGrams ? String(order.packageWeightGrams) : '');
    setPaymentStatusVal(order.paymentStatus || 'pending');
  };

  // Save Order Status & Payment Status
  const handleSaveOrderStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder || !adminToken) return;

    try {
      const weightNum = packageWeightVal.trim() ? Math.round(Number(packageWeightVal)) : null;
      const res = await fetch(`/api/orders/${editingOrder.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          status: orderStatusVal,
          courierName: courierNameVal,
          trackingNumber: trackingNumberVal,
          serviceType: orderServiceTypeVal,
          packageWeightGrams: weightNum !== null && Number.isFinite(weightNum) && weightNum > 0 ? weightNum : null,
          paymentStatus: paymentStatusVal,
        }),
      });

      if (res.ok) {
        showToast(`Order ${editingOrder.id} updated (Status: ${orderStatusVal}, Payment: ${paymentStatusVal})`);
        setEditingOrder(null);
        await fetchAdminData();
      }
    } catch {
      alert('Failed to update order status');
    }
  };

  // Delete (Archive) Order
  const handleConfirmArchiveOrder = async () => {
    if (!archiveTargetOrder || !adminToken) return;
    const targetId = archiveTargetOrder.id;
    setArchiveProcessing(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(targetId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to delete order');
      setArchiveTargetOrder(null);
      showToast(`Order ${targetId} removed from active orders list`);
      await fetchAdminData();
    } catch (e: any) {
      alert(e?.message || 'Error deleting order');
    } finally {
      setArchiveProcessing(false);
    }
  };

  // Restore Archived Order
  const handleRestoreOrder = async (order: Order) => {
    if (!adminToken) return;
    setRestoringOrderId(order.id);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/restore`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to restore order');
      showToast(`Order ${order.id} restored to active orders`);
      await fetchAdminData();
    } catch (e: any) {
      alert(e?.message || 'Error restoring order');
    } finally {
      setRestoringOrderId(null);
    }
  };

  // Permanently Delete Archived Order (preserves tax & Razorpay payment records)
  const handleConfirmPermanentDeleteOrder = async () => {
    if (!permanentDeleteOrder || !adminToken) return;
    const targetId = permanentDeleteOrder.id;
    setPermanentDeleteProcessing(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(targetId)}/permanent`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to permanently delete order');
      setPermanentDeleteOrder(null);
      showToast(`Order ${targetId} permanently removed (tax & payment records preserved)`);
      await fetchAdminData();
    } catch (e: any) {
      alert(e?.message || 'Error permanently deleting order');
    } finally {
      setPermanentDeleteProcessing(false);
    }
  };

  const downloadAdminPdf = async (url: string, filename: string, init?: RequestInit) => {
    if (!adminToken) return;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${adminToken}`,
      'Cache-Control': 'no-cache',
      ...(init?.headers as Record<string, string> | undefined),
    };
    const sep = url.includes('?') ? '&' : '?';
    const bustedUrl = !init?.method || init.method === 'GET' ? `${url}${sep}_t=${Date.now()}` : url;
    const res = await fetch(bustedUrl, { ...init, headers, cache: 'no-store' });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Failed to download PDF (${res.status})`);
    }
    const blob = await res.blob();
    const downloadUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(downloadUrl);
  };

  // Download Tax Invoice PDF as Store Admin (Document 1: A4 Portrait 210 × 297 mm)
  const handleAdminDownloadPdf = async (order: Order) => {
    if (!adminToken) return;
    setAdminDownloadingPdfId(order.id);
    try {
      await downloadAdminPdf(
        `/api/orders/${encodeURIComponent(order.id)}/invoice/pdf`,
        `StitchwellLane-Tax-Invoice-${order.invoiceNumber || order.id}.pdf`,
      );
    } catch (e: any) {
      alert(e.message || 'Error downloading invoice PDF');
    } finally {
      setAdminDownloadingPdfId(null);
    }
  };

  const buildOrderLabelQuery = (order: Order) => {
    const params = new URLSearchParams();
    if (order.courierName?.trim()) params.set('courierName', order.courierName.trim());
    if (order.trackingNumber?.trim()) params.set('awb', order.trackingNumber.trim());
    if (order.serviceType) params.set('serviceType', order.serviceType);
    return params.toString() ? `?${params.toString()}` : '';
  };

  // Download Courier Label PDF as Store Admin (Document 2: 4 × 6 in / 100 × 150 mm Portrait)
  const handleAdminDownloadLabel = async (order: Order) => {
    if (!adminToken) return;
    setAdminDownloadingPdfId(`${order.id}-label`);
    try {
      await downloadAdminPdf(
        `/api/admin/orders/${encodeURIComponent(order.id)}/label.pdf${buildOrderLabelQuery(order)}`,
        `StitchwellLane-Courier-Label-${order.trackingNumber || order.id}.pdf`,
      );
    } catch (e: any) {
      alert(e.message || 'Error downloading courier label PDF');
    } finally {
      setAdminDownloadingPdfId(null);
    }
  };

  // Download Both Documents PDF (Page 1: A4 Tax Invoice, Page 2: 4 × 6 Courier Label)
  const handleAdminDownloadBoth = async (order: Order) => {
    if (!adminToken) return;
    setAdminDownloadingPdfId(`${order.id}-both`);
    try {
      await downloadAdminPdf(
        `/api/admin/orders/${encodeURIComponent(order.id)}/documents.pdf${buildOrderLabelQuery(order)}`,
        `StitchwellLane-Invoice-And-Label-${order.id}.pdf`,
      );
    } catch (e: any) {
      alert(e.message || 'Error downloading combined documents PDF');
    } finally {
      setAdminDownloadingPdfId(null);
    }
  };

  const toggleOrderSelection = (orderId: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId],
    );
  };

  const toggleAllFilteredOrders = () => {
    const visibleIds = filteredOrders.map((o) => o.id);
    if (visibleIds.length === 0) return;
    const allSelected = visibleIds.every((id) => selectedOrderIds.includes(id));
    setSelectedOrderIds(allSelected ? [] : visibleIds);
  };

  const handleBulkOrderPdf = async (mode: 'labels_single' | 'labels_a4' | 'invoices' | 'documents') => {
    if (!adminToken || selectedOrderIds.length === 0) return;
    setBulkPdfLoading(mode);
    try {
      const endpoint =
        mode === 'invoices'
          ? '/api/admin/orders/invoices.pdf'
          : mode === 'documents'
          ? '/api/admin/orders/documents.pdf'
          : '/api/admin/orders/labels.pdf';
      const payload =
        mode === 'labels_a4'
          ? { ids: selectedOrderIds, layout: 'a4x4' }
          : mode === 'labels_single'
          ? { ids: selectedOrderIds, layout: 'single' }
          : { ids: selectedOrderIds };
      const filename =
        mode === 'invoices'
          ? 'StitchwellLane-Bulk-Tax-Invoices-A4.pdf'
          : mode === 'documents'
          ? 'StitchwellLane-Invoice-And-Label-Bulk.pdf'
          : mode === 'labels_a4'
          ? 'StitchwellLane-Bulk-Courier-Labels-A4-2x2.pdf'
          : 'StitchwellLane-Bulk-Courier-Labels-4x6.pdf';

      await downloadAdminPdf(endpoint, filename, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (e: any) {
      alert(e.message || 'Bulk PDF download failed');
    } finally {
      setBulkPdfLoading(null);
    }
  };

  // Toggle Inquiry Status
  const handleUpdateInquiryStatus = async (id: string, currentStatus: string) => {
    if (!adminToken) return;
    const nextStatus = currentStatus === 'resolved' ? 'new' : 'resolved';
    try {
      const res = await fetch(`/api/contact/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        showToast(`Inquiry marked as ${nextStatus}`);
        await fetchAdminData();
      }
    } catch {
      alert('Failed to update inquiry status');
    }
  };

  // Create Coupon (with mandatory IST Start & Expiry dates)
  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setCouponFormError('');
    if (!adminToken) return;

    const cleanCode = couponCode.toUpperCase().trim();
    if (!cleanCode) {
      setCouponFormError('Coupon Code is required.');
      return;
    }
    const numericVal = Number(couponVal);
    if (!Number.isFinite(numericVal) || numericVal <= 0) {
      setCouponFormError('Discount Value must be greater than 0.');
      return;
    }
    if (couponType === 'percentage' && numericVal > 100) {
      setCouponFormError('Percentage discount cannot exceed 100%.');
      return;
    }
    const numericMin = Number(couponMinOrder);
    if (couponMinOrder.trim() === '' || !Number.isFinite(numericMin) || numericMin < 0) {
      setCouponFormError('Minimum Order Value must be 0 or greater.');
      return;
    }

    const scheduleCheck = validateCouponSchedule(couponStartDate, couponExpiryDate);
    if (!scheduleCheck.valid || !scheduleCheck.startIso || !scheduleCheck.expiryIso) {
      setCouponFormError(scheduleCheck.error || 'Please enter valid Start and Expiry dates (IST).');
      return;
    }

    try {
      setCouponSaving(true);
      const res = await fetch('/api/coupons', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          code: cleanCode,
          discountType: couponType,
          discountValue: numericVal,
          minOrderValue: numericMin,
          startDate: scheduleCheck.startIso,
          expiryDate: scheduleCheck.expiryIso,
          description:
            couponDesc.trim() ||
            `${numericVal}${couponType === 'percentage' ? '%' : '₹'} off on orders above ₹${numericMin.toLocaleString('en-IN')}`,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCouponFormError(data.error || 'Failed to create coupon.');
        return;
      }

      const createdStatus = data.status || 'Active';
      showToast(
        createdStatus === 'Scheduled'
          ? `Coupon ${cleanCode} scheduled for ${formatISTDateTime(scheduleCheck.startIso)}`
          : `Coupon ${cleanCode} saved (${createdStatus})`
      );
      setShowAddCoupon(false);
      setCouponCode('');
      setCouponDesc('');
      setCouponFormError('');
      await refreshCoupons();
      await fetchAdminData();
    } catch {
      setCouponFormError('Failed to create coupon. Please check your connection and try again.');
    } finally {
      setCouponSaving(false);
    }
  };

  // Toggle Coupon Enabled / Disabled
  const handleToggleCouponStatus = async (coupon: Coupon) => {
    if (!adminToken) return;
    try {
      setCouponTogglingCode(coupon.code);
      const res = await fetch(`/api/coupons/${encodeURIComponent(coupon.code)}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ active: !coupon.active }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.error || 'Failed to update coupon status');
        return;
      }
      showToast(`Coupon ${coupon.code} is now ${data.status || (!coupon.active ? 'Active' : 'Disabled')}`);
      await refreshCoupons();
    } catch {
      alert('Failed to update coupon status');
    } finally {
      setCouponTogglingCode(null);
    }
  };

  // Delete Coupon
  const handleDeleteCoupon = async (code: string) => {
    if (!confirm(`Delete coupon code ${code}?`)) return;
    if (!adminToken) return;

    try {
      await fetch(`/api/coupons/${encodeURIComponent(code)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      showToast(`Coupon ${code} removed`);
      await refreshCoupons();
      await fetchAdminData();
    } catch {
      alert('Failed to delete coupon');
    }
  };

  const catalogProducts = adminProducts.length > 0 ? adminProducts : products;

  // Filtered Products (searches Internal SKU, Supplier Code, Product Name, Supplier Name, Category, Colour)
  const filteredProducts = useMemo(() => {
    return catalogProducts.filter((p) => {
      const matchSearch =
        !productSearch || matchesAdminProductSearch(p, productSearch, suppliersList, batchesList);

      const matchCategory = productMatchesCategory(p, productCategoryFilter);

      const totalStock = p.sizes.reduce((acc, s) => acc + s.stock, 0);
      let matchStock = true;
      if (productStockFilter === 'low_stock') matchStock = totalStock > 0 && totalStock < 10;
      else if (productStockFilter === 'out_of_stock') matchStock = totalStock === 0;
      else if (productStockFilter === 'in_stock') matchStock = totalStock >= 10;

      return matchSearch && matchCategory && matchStock;
    });
  }, [catalogProducts, productSearch, productCategoryFilter, productStockFilter, suppliersList, batchesList]);

  const activeOrdersCount = useMemo(() => orders.filter((o) => !o.archivedAt).length, [orders]);
  const archivedOrdersCount = useMemo(() => orders.filter((o) => Boolean(o.archivedAt)).length, [orders]);

  // Filtered Orders
  const filteredOrders = useMemo(() => {
    const showArchived = orderViewMode === 'archived' || orderStatusFilter === 'archived';
    return orders.filter((o) => {
      const isArchived = Boolean(o.archivedAt);
      if (showArchived ? !isArchived : isArchived) return false;

      const q = orderSearch.toLowerCase().trim();
      const matchSearch =
        !q ||
        o.id.toLowerCase().includes(q) ||
        (o.invoiceNumber && o.invoiceNumber.toLowerCase().includes(q)) ||
        `inv-2026-${o.id.replace('SWL-2026-', '')}`.toLowerCase().includes(q) ||
        o.customer.name.toLowerCase().includes(q) ||
        o.customer.email.toLowerCase().includes(q) ||
        (o.trackingNumber && o.trackingNumber.toLowerCase().includes(q));

      let matchStatus = true;
      if (orderStatusFilter === 'all' || orderStatusFilter === 'archived') {
        matchStatus = true;
      } else if (orderStatusFilter === 'cod-outstanding') {
        matchStatus = o.paymentMethod === 'cod' && o.paymentStatus !== 'paid';
      } else if (orderStatusFilter === 'cod-paid') {
        matchStatus = o.paymentMethod === 'cod' && o.paymentStatus === 'paid';
      } else {
        matchStatus = o.status.toLowerCase() === orderStatusFilter.toLowerCase();
      }

      return matchSearch && matchStatus;
    });
  }, [orders, orderSearch, orderStatusFilter, orderViewMode]);

  // =========================================================================
  // AUTH GUARD: show loader while verifying token, then render dashboard
  // =========================================================================
  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center">
        <div className="text-center space-y-3">
          <RefreshCw className="w-7 h-7 animate-spin text-[#3D4E41] mx-auto" />
          <p className="text-xs text-[#888073] font-medium">Verifying admin session…</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    // navigate() already dispatched in useEffect; render nothing while redirecting
    return null;
  }

  // =========================================================================
  // VIEW: UNLOCKED DEDICATED ADMIN DASHBOARD
  // =========================================================================
  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col antialiased text-[#181818]">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#181818] text-white px-4 py-3 rounded-lg shadow-xl text-xs font-medium flex items-center gap-2 animate-in slide-in-from-bottom duration-200 border border-[#3A3A3A]">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Admin Header Bar */}
      <header className="bg-white border-b border-[#E8E2D6] sticky top-0 z-30 shadow-2xs">
        <div className="px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="hidden lg:flex p-2 rounded hover:bg-[#FAF8F5] text-[#524E47] transition-colors"
              title="Toggle Sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              onClick={() => setIsMobileNavOpen(!isMobileNavOpen)}
              className="lg:hidden p-2 rounded hover:bg-[#FAF8F5] text-[#524E47]"
              title="Mobile Menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5">
              <span className="font-editorial text-xl font-bold tracking-tight text-[#181818]">
                Stitchwelllane
              </span>
              <span className="font-editorial font-bold text-[10px] px-1.5 py-0.5 rounded bg-[#181818] text-[#FAF8F5] tracking-widest shrink-0">
                SL
              </span>
              <span className="hidden sm:inline-block text-[10px] uppercase font-bold tracking-widest px-2 py-0.5 rounded bg-[#FAF8F5] border border-[#E8E2D6] text-[#3D4E41]">
                Admin Console
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={fetchAdminData}
              disabled={loading}
              className="px-3 py-1.5 bg-[#FAF8F5] border border-[#D5CBB9] rounded text-xs font-semibold text-[#181818] hover:bg-[#F0EAE1] flex items-center gap-1.5 transition-colors shadow-2xs"
              title="Refresh Data from Server"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#3D4E41] ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sync</span>
            </button>

            <button
              onClick={() => navigate('home')}
              className="px-3 py-1.5 bg-white border border-[#D5CBB9] rounded text-xs font-semibold text-[#524E47] hover:text-[#181818] flex items-center gap-1.5 transition-colors shadow-2xs"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">View Store</span>
            </button>

            <button
              onClick={handleLogout}
              className="px-3 py-1.5 bg-[#181818] text-white rounded text-xs font-semibold hover:bg-[#2C2C2C] flex items-center gap-1.5 transition-colors shadow-2xs"
            >
              <Lock className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Admin Workspace with Sidebar */}
      <div className="flex-1 flex overflow-hidden">
        {/* DESKTOP SIDEBAR */}
        <aside
          className={`bg-white border-r border-[#E8E2D6] shrink-0 transition-all duration-300 flex flex-col justify-between ${
            isSidebarOpen ? 'w-64' : 'w-20'
          } hidden lg:flex`}
        >
          <div className="p-4 space-y-6">
            {/* Navigation links */}
            <nav className="space-y-1">
              {[
                { id: 'overview', label: 'Overview & KPIs', icon: BarChart3 },
                { id: 'finder', label: 'Instant SKU Finder', icon: Search },
                { id: 'products', label: 'Products & Catalog', icon: ShoppingBag, badge: products.length },
                { id: 'recategorise', label: 'Re-categorise Products', icon: RefreshCw },
                { id: 'add_product', label: isEditingMode ? 'Edit Product' : 'Add New Product', icon: Plus },
                { id: 'suppliers', label: 'Suppliers & Batches', icon: Store, badge: suppliersList.length },
                { id: 'pricing', label: 'Pricing & Discounts', icon: DollarSign },
                { id: 'inventory', label: 'Inventory & Stock', icon: Layers, badge: stats?.lowStockCount, badgeColor: 'bg-amber-100 text-amber-900' },
                { id: 'orders', label: 'Customer Orders', icon: Package, badge: activeOrdersCount },
                { id: 'payments', label: 'Razorpay Settings', icon: CreditCard },
                { id: 'customers', label: 'Customer Directory', icon: Users, badge: customers.length },
                { id: 'coupons', label: 'Coupons & Promos', icon: Tag, badge: coupons.length },
                { id: 'sale_ads', label: 'Sale Advertisement Manager', icon: Megaphone, badge: saleAds.length },
                { id: 'inquiries', label: 'Customer Inquiries', icon: MessageSquare, badge: stats?.pendingInquiries, badgeColor: 'bg-rose-100 text-rose-800' },
                { id: 'reports', label: 'Purchase & Profit Reports', icon: FileText },
                { id: 'analytics', label: 'Sales Analytics', icon: TrendingUp },
                { id: 'settings', label: 'Store Settings', icon: Settings },
              ].map((item) => {
                const Icon = item.icon;
                const isActive = adminTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      if (item.id === 'add_product' && !isEditingMode) {
                        resetProductForm();
                      }
                      if (item.id === 'payments') {
                        setPaymentSubTab('settings');
                        fetchRazorpayConfig();
                      }
                      setAdminTab(item.id as AdminTab);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-[#181818] text-white shadow-xs font-semibold'
                        : 'text-[#524E47] hover:bg-[#FAF8F5] hover:text-[#181818]'
                    }`}
                    title={item.label}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-[#736E66]'}`} />
                      {isSidebarOpen && <span className="truncate">{item.label}</span>}
                    </div>

                    {isSidebarOpen && item.badge !== undefined && item.badge > 0 && (
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full font-bold ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : item.badgeColor || 'bg-[#F0ECE1] text-[#524E47]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Bottom user profile card */}
          {isSidebarOpen ? (
            <div className="p-4 border-t border-[#E8E2D6] bg-[#FAF8F5] m-3 rounded-lg text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#181818]">Master Atelier</span>
                <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.5 rounded">
                  Active
                </span>
              </div>
              <p className="text-[11px] text-[#736E66]">admin@stitchwelllane.com</p>
              <div className="pt-2 text-[10px] font-mono text-[#888073]">
                Currency: INR (₹) · Live DB
              </div>
            </div>
          ) : (
            <div className="p-3 border-t border-[#E8E2D6] flex justify-center">
              <div className="w-8 h-8 rounded-full bg-[#181818] text-white flex items-center justify-center text-xs font-bold font-editorial">
                S
              </div>
            </div>
          )}
        </aside>

        {/* MOBILE NAVIGATION DRAWER */}
        {isMobileNavOpen && (
          <div className="fixed inset-0 z-40 bg-black/50 lg:hidden flex">
            <div className="w-72 bg-white h-full p-4 flex flex-col justify-between shadow-2xl overflow-y-auto">
              <div>
                <div className="flex justify-between items-center pb-4 border-b border-[#E8E2D6] mb-4">
                  <span className="font-editorial text-lg font-bold text-[#181818]">Navigation</span>
                  <button onClick={() => setIsMobileNavOpen(false)} className="p-1 text-[#524E47]">
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <nav className="space-y-1">
                  {[
                    { id: 'overview', label: 'Overview & KPIs', icon: BarChart3 },
                    { id: 'finder', label: 'Instant SKU Finder', icon: Search },
                    { id: 'products', label: 'Products & Catalog', icon: ShoppingBag },
                    { id: 'recategorise', label: 'Re-categorise Products', icon: RefreshCw },
                    { id: 'add_product', label: isEditingMode ? 'Edit Product' : 'Add New Product', icon: Plus },
                    { id: 'suppliers', label: 'Suppliers & Batches', icon: Store },
                    { id: 'pricing', label: 'Pricing & Discounts', icon: DollarSign },
                    { id: 'inventory', label: 'Inventory & Stock', icon: Layers },
                    { id: 'orders', label: 'Customer Orders', icon: Package },
                    { id: 'payments', label: 'Razorpay Settings', icon: CreditCard },
                    { id: 'customers', label: 'Customer Directory', icon: Users },
                    { id: 'coupons', label: 'Coupons & Promos', icon: Tag },
                    { id: 'sale_ads', label: 'Sale Advertisement Manager', icon: Megaphone },
                    { id: 'inquiries', label: 'Customer Inquiries', icon: MessageSquare },
                    { id: 'reports', label: 'Purchase & Profit Reports', icon: FileText },
                    { id: 'analytics', label: 'Sales Analytics', icon: TrendingUp },
                    { id: 'settings', label: 'Store Settings', icon: Settings },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          if (item.id === 'add_product' && !isEditingMode) {
                            resetProductForm();
                          }
                          if (item.id === 'payments') {
                            setPaymentSubTab('settings');
                            fetchRazorpayConfig();
                          }
                          setAdminTab(item.id as AdminTab);
                          setIsMobileNavOpen(false);
                        }}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium ${
                          adminTab === item.id
                            ? 'bg-[#181818] text-white font-semibold'
                            : 'text-[#524E47] hover:bg-[#FAF8F5]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="pt-4 border-t border-[#E8E2D6]">
                <button
                  onClick={handleLogout}
                  className="w-full py-2 bg-rose-50 text-rose-700 text-xs font-semibold rounded flex items-center justify-center gap-2"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Lock Console</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MAIN CONTENT AREA */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 max-w-7xl">
          {!(businessSettings?.gstin?.trim() || BRAND_CONFIG.seller.gstin?.trim()) && (
            <div className="mb-5 p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Invoices &amp; Shipping Labels are missing GSTIN</p>
                  <p className="text-[11px] text-amber-900 mt-0.5">
                    Add your store GSTIN, address, logo, and authorised signature in <strong>Store Settings → Business Details</strong>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdminTab('settings')}
                className="px-3 py-1.5 bg-amber-900 text-white rounded-lg text-[11px] font-semibold hover:bg-amber-950 shrink-0 self-start sm:self-auto cursor-pointer"
              >
                Open Business Details
              </button>
            </div>
          )}
          {/* ========================================================================= */}
          {/* TAB 1: OVERVIEW & KPIS */}
          {/* ========================================================================= */}
          {adminTab === 'overview' && stats && (
            <div className="space-y-8 animate-in fade-in duration-150">
              {/* Header Title */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E8E2D6]">
                <div>
                  <h2 className="text-2xl font-editorial font-bold text-[#181818]">
                    Atelier Executive Overview
                  </h2>
                  <p className="text-xs text-[#666056] mt-0.5">
                    Real-time INR revenue, fulfillment statuses, and inventory alert indicators.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setPaymentSubTab('settings');
                      fetchRazorpayConfig();
                      setAdminTab('payments');
                    }}
                    className="px-3.5 py-2 bg-white border border-[#D5CBB9] text-[#181818] text-xs font-semibold rounded-lg flex items-center gap-1.5 shadow-xs hover:bg-[#FAF8F5] transition-colors cursor-pointer"
                  >
                    <CreditCard className="w-3.5 h-3.5 text-[#524E47]" />
                    <span>Razorpay Settings</span>
                  </button>
                  <button
                    onClick={() => {
                      resetProductForm();
                      setAdminTab('add_product');
                    }}
                    className="px-3.5 py-2 bg-[#181818] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 shadow-xs hover:bg-[#2C2C2C] transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Garment</span>
                  </button>
                </div>
              </div>

              {/* 4 Main KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-5 rounded-xl border border-[#E8E2D6] shadow-xs space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#736E66]">
                    Verified INR Revenue
                  </span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold font-mono text-[#181818]">
                      ₹{stats.totalRevenue.toLocaleString('en-IN')}
                    </span>
                    <span className="text-[10px] text-emerald-800 font-bold bg-emerald-50 px-1.5 py-0.5 rounded">
                      Paid
                    </span>
                  </div>
                  <p className="text-[11px] text-[#888073]">Razorpay verified + COD collected</p>
                </div>

                <div className="bg-white p-5 rounded-xl border border-[#E8E2D6] shadow-xs space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#736E66]">
                    Total Orders Placed
                  </span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold font-mono text-[#181818]">
                      {stats.totalOrders}
                    </span>
                    <span className="text-[10px] text-[#524E47] bg-[#FAF8F5] px-1.5 py-0.5 rounded border border-[#E8E2D6]">
                      {stats.pendingOrdersCount || 0} Pending
                    </span>
                  </div>
                  <p className="text-[11px] text-[#888073]">Prepaid online & COD dispatch</p>
                </div>

                <div className="bg-white p-5 rounded-xl border border-[#E8E2D6] shadow-xs space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#736E66]">
                    Average Order Value (AOV)
                  </span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold font-mono text-[#181818]">
                      ₹{stats.avgOrderValue.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#888073]">Per transaction luxury basket</p>
                </div>

                <div className="bg-white p-5 rounded-xl border border-[#E8E2D6] shadow-xs space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#736E66]">
                    Low Stock Alerts
                  </span>
                  <div className="flex items-baseline gap-2">
                    <span
                      className={`text-2xl font-bold font-mono ${
                        stats.lowStockCount > 0 ? 'text-amber-800' : 'text-emerald-800'
                      }`}
                    >
                      {stats.lowStockCount}
                    </span>
                    <span className="text-[10px] text-slate-500 font-medium">Garments &lt; 5 units</span>
                  </div>
                  <p className="text-[11px] text-[#888073]">Requires workshop replenishment</p>
                </div>
              </div>

              {/* Low Stock Warning Box */}
              {stats.lowStockProducts.length > 0 && (
                <div className="bg-amber-50/70 border border-amber-200/90 p-5 rounded-xl space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-amber-900 font-semibold text-xs">
                      <AlertTriangle className="w-4 h-4 text-amber-700" />
                      <span>Low Inventory Stock Alert ({stats.lowStockCount} Garments)</span>
                    </div>
                    <button
                      onClick={() => setAdminTab('inventory')}
                      className="text-xs text-amber-900 hover:underline font-semibold"
                    >
                      Manage Inventory &rarr;
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                    {stats.lowStockProducts.map((p) => (
                      <div key={p.id} className="p-3 bg-white rounded-lg border border-amber-200 shadow-2xs flex flex-col justify-between">
                        <div>
                          <p className="font-semibold text-[#181818] truncate">{p.name}</p>
                          <p className="text-[11px] font-mono text-[#888073]">{p.sku}</p>
                        </div>
                        <div className="flex gap-1.5 mt-2 flex-wrap">
                          {p.sizes.map((s: any) => (
                            <span
                              key={s.size}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                                s.stock < 5 ? 'bg-rose-100 text-rose-800 font-bold' : 'bg-[#FAF8F5] text-slate-700'
                              }`}
                            >
                              {s.size}: {s.stock}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recent Orders Overview */}
              <div className="bg-white rounded-xl border border-[#E8E2D6] shadow-xs overflow-hidden">
                <div className="p-5 border-b border-[#E8E2D6] flex justify-between items-center">
                  <div>
                    <h3 className="font-editorial text-lg font-bold text-[#181818]">
                      Recent Customer Transactions
                    </h3>
                    <p className="text-xs text-[#736E66]">Latest placed orders requiring fulfillment or dispatch.</p>
                  </div>
                  <button
                    onClick={() => setAdminTab('orders')}
                    className="text-xs text-[#3D4E41] hover:underline font-semibold"
                  >
                    View All Orders &rarr;
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#FAF8F5] text-[#524E47] uppercase tracking-wider border-b border-[#E8E2D6]">
                      <tr>
                        <th className="py-3 px-4">Order ID</th>
                        <th className="py-3 px-4">Customer</th>
                        <th className="py-3 px-4">Destination</th>
                        <th className="py-3 px-4">Total</th>
                        <th className="py-3 px-4">Payment</th>
                        <th className="py-3 px-4">Fulfillment</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFE9DF]">
                      {orders.slice(0, 5).map((o) => (
                        <tr key={o.id} className="hover:bg-[#FAF8F5]">
                          <td className="py-3 px-4 font-mono font-bold text-[#181818]">{o.id}</td>
                          <td className="py-3 px-4">
                            <span className="font-semibold block text-[#181818]">{o.customer.name}</span>
                            <span className="text-[11px] text-[#736E66]">{o.customer.email}</span>
                          </td>
                          <td className="py-3 px-4 text-[#524E47]">
                            {o.shippingAddress.city}, {o.shippingAddress.state} ({o.shippingAddress.pincode})
                          </td>
                          <td className="py-3 px-4 font-bold tabular-nums text-[#181818]">
                            ₹{o.total.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold capitalize ${
                                o.paymentStatus === 'paid'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {o.paymentMethod.toUpperCase()} · {o.paymentStatus}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#FAF8F5] text-[#181818] border border-[#DDD4C5]">
                              {o.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() => openOrderFulfillmentModal(o)}
                              className="px-2.5 py-1 text-xs bg-[#181818] text-white rounded hover:bg-[#2C2C2C] font-medium"
                            >
                              Fulfill
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 2: PRODUCTS & CATALOG */}
          {/* ========================================================================= */}
          {adminTab === 'products' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E8E2D6]">
                <div>
                  <h2 className="text-2xl font-editorial font-bold text-[#181818]">
                    Garment Catalog & Apparel Management
                  </h2>
                  <p className="text-xs text-[#666056] mt-0.5">
                    Managing {filteredProducts.length} of {catalogProducts.length} active collection items.
                  </p>
                </div>
                <button
                  onClick={() => {
                    resetProductForm();
                    setAdminTab('add_product');
                  }}
                  className="px-4 py-2 bg-[#181818] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 shadow-xs hover:bg-[#2C2C2C] transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add New Garment</span>
                </button>
              </div>

              {/* Filters & Search Toolbar */}
              <div className="bg-white p-4 rounded-xl border border-[#E8E2D6] shadow-xs flex flex-col md:flex-row gap-3 items-center justify-between">
                <div className="relative w-full md:w-80">
                  <Search className="w-4 h-4 text-[#888073] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search SKU, supplier code, name, supplier, category, colour..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-[#D5CBB9] rounded-lg bg-[#FAF8F5] focus:bg-white focus:outline-none focus:border-[#181818]"
                  />
                </div>

                <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto text-xs">
                  <select
                    value={productCategoryFilter}
                    onChange={(e) => setProductCategoryFilter(e.target.value)}
                    className="px-3 py-2 border border-[#D5CBB9] rounded-lg bg-[#FAF8F5] text-xs font-medium"
                  >
                    <option value="all">All Categories</option>
                    {[...CENTRAL_CATEGORIES]
                      .sort((a, b) => a.sortOrder - b.sortOrder)
                      .map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                  </select>

                  <select
                    value={productStockFilter}
                    onChange={(e) => setProductStockFilter(e.target.value as any)}
                    className="px-3 py-2 border border-[#D5CBB9] rounded-lg bg-[#FAF8F5] text-xs font-medium"
                  >
                    <option value="all">All Stock Statuses</option>
                    <option value="in_stock">Healthy (10+)</option>
                    <option value="low_stock">Low Stock (&lt;10)</option>
                    <option value="out_of_stock">Out of Stock</option>
                  </select>
                </div>
              </div>

              {/* Bulk Selection Toolbar */}
              {selectedProductIds.length > 0 && (
                <div className="bg-[#FAF8F5] border border-[#D5CBB9] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#181818]">{selectedProductIds.length} selected</span>
                    <button
                      type="button"
                      onClick={() => setSelectedProductIds([])}
                      className="text-[#736E66] hover:text-[#181818] underline"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[#524E47] font-medium">Change category to:</span>
                    <select
                      value={bulkTargetCategory}
                      onChange={(e) => setBulkTargetCategory(e.target.value as Product['category'])}
                      className="px-2.5 py-1.5 border border-[#D5CBB9] rounded-lg bg-white text-xs font-medium"
                    >
                      {[...CENTRAL_CATEGORIES]
                        .sort((a, b) => a.sortOrder - b.sortOrder)
                        .map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.label}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={bulkUpdatingCategory}
                      onClick={() => handleBulkChangeCategory('set')}
                      className="px-3.5 py-1.5 bg-[#3D4E41] text-white rounded-lg font-semibold hover:bg-[#2F3D33] disabled:opacity-50"
                    >
                      {bulkUpdatingCategory ? 'Updating...' : 'Set Primary'}
                    </button>
                    <button
                      type="button"
                      disabled={bulkUpdatingCategory}
                      onClick={() => handleBulkChangeCategory('add')}
                      className="px-3.5 py-1.5 bg-[#181818] text-white rounded-lg font-semibold hover:bg-[#2C2C2C] disabled:opacity-50"
                      title="Keep existing categories and also show selected products in this category"
                    >
                      {bulkUpdatingCategory ? 'Adding...' : '+ Also Add Category'}
                    </button>
                  </div>
                </div>
              )}

              {/* Product Table */}
              <div className="bg-white rounded-xl border border-[#E8E2D6] shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#FAF8F5] text-[#524E47] uppercase tracking-wider border-b border-[#E8E2D6]">
                      <tr>
                        <th className="py-3 px-3 w-8">
                          <input
                            type="checkbox"
                            aria-label="Select all filtered products"
                            checked={
                              filteredProducts.length > 0 &&
                              filteredProducts.every((fp) => selectedProductIds.includes(fp.id))
                            }
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedProductIds(filteredProducts.map((fp) => fp.id));
                              } else {
                                setSelectedProductIds([]);
                              }
                            }}
                            className="accent-[#3D4E41]"
                          />
                        </th>
                        <th className="py-3 px-4">Product</th>
                        <th className="py-3 px-4">Your SKU</th>
                        <th className="py-3 px-4">Supplier</th>
                        <th className="py-3 px-4">Supplier Code</th>
                        <th className="py-3 px-4">Category</th>
                        <th className="py-3 px-4">Price (₹)</th>
                        <th className="py-3 px-4">Sizes</th>
                        <th className="py-3 px-4">Total Stock</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFE9DF]">
                      {filteredProducts.map((p) => {
                        const totalStock = p.sizes.reduce((acc, s) => acc + s.stock, 0);
                        const isChecked = selectedProductIds.includes(p.id);
                        const displaySupplier =
                          p.supplierName ||
                          suppliersList.find((s) => s.id === p.supplierId)?.name ||
                          batchesList.find((b) => b.productId === p.id)?.supplierName ||
                          '';
                        const displaySupplierCode =
                          p.supplierProductCode ||
                          batchesList.find((b) => b.productId === p.id && b.supplierProductCode)?.supplierProductCode ||
                          '';
                        return (
                          <tr key={p.id} className="hover:bg-[#FAF8F5] transition-colors">
                            <td className="py-3 px-3">
                              <input
                                type="checkbox"
                                aria-label={`Select ${p.name}`}
                                checked={isChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedProductIds((prev) => (prev.includes(p.id) ? prev : [...prev, p.id]));
                                  } else {
                                    setSelectedProductIds((prev) => prev.filter((id) => id !== p.id));
                                  }
                                }}
                                className="accent-[#3D4E41]"
                              />
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <img
                                  src={p.images[0]}
                                  alt=""
                                  className="w-10 h-12 object-cover rounded bg-[#FAF8F5] border border-[#DDD4C5] shrink-0"
                                />
                                <div>
                                  <p className="font-semibold text-[#181818]">{p.name}</p>
                                  {Array.isArray(p.colors) && p.colors.length > 0 && (
                                    <p className="text-[10px] text-[#736E66] mt-0.5">
                                      {p.colors.map((c) => c.name).filter(Boolean).join(', ')}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-[#FAF8F5] border border-[#D5CBB9] text-[#181818]">
                                {p.sku}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-[#524E47] whitespace-nowrap">
                              {displaySupplier || <span className="text-[#B8B0A4]">—</span>}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {displaySupplierCode ? (
                                <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-[#F5EFE2] border border-[#D5B778]/50 text-[#6F5A32]">
                                  {displaySupplierCode}
                                </span>
                              ) : (
                                <span className="text-[#B8B0A4]">—</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-[#524E47]">
                              <div className="flex flex-wrap gap-1">
                                {getProductCategories(p).map((ck, cIdx) => (
                                  <span
                                    key={ck}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                      cIdx === 0
                                        ? 'bg-[#FAF8F5] border border-[#D5CBB9] text-[#181818]'
                                        : 'bg-[#EEF2EE] text-[#3D4E41]'
                                    }`}
                                  >
                                    {getCategoryLabel(ck)}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="font-bold tabular-nums text-[#181818]">
                                ₹{p.price.toLocaleString('en-IN')}
                              </div>
                              {p.originalPrice > p.price && (
                                <div className="text-[10px] text-[#888073] line-through font-mono">
                                  ₹{p.originalPrice.toLocaleString('en-IN')}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <span className="text-[10px] text-[#736E66] font-mono">
                                {p.sizes.map((s) => `${s.size}:${s.stock}`).join('  ')}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  totalStock === 0
                                    ? 'bg-rose-100 text-rose-800'
                                    : totalStock < 10
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {totalStock} units
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  onClick={() => setBarcodeModalProduct(p)}
                                  className="p-1.5 text-[#7A3E36] hover:bg-[#FAF1EE] rounded border border-[#E8E2D6]"
                                  title="Barcode & QR Label"
                                >
                                  <QrCode className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => openQuickStock(p)}
                                  className="p-1.5 text-[#524E47] hover:bg-[#FAF8F5] rounded border border-[#E8E2D6]"
                                  title="Quick Stock Adjustment"
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => startEditProduct(p)}
                                  className="p-1.5 text-[#3D4E41] hover:bg-[#FAF8F5] rounded border border-[#E8E2D6]"
                                  title="Full Edit"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDeleteProduct(p.id, p.name)}
                                  className="p-1.5 text-rose-600 hover:bg-rose-50 rounded border border-rose-200"
                                  title="Delete from Catalog"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 3: ADD / EDIT PRODUCT FORM */}
          {/* ========================================================================= */}
          {/* TAB: RE-CATEGORISE PRODUCTS                                               */}
          {/* ========================================================================= */}
          {adminTab === 'recategorise' && adminToken && (
            <RecategoriseTab
              adminToken={adminToken}
              onApplied={async (message) => {
                showToast(message);
                await refreshProducts();
                await fetchAdminData();
              }}
            />
          )}

          {/* ========================================================================= */}
          {/* TAB: INSTANT SKU FINDER */}
          {/* ========================================================================= */}
          {adminTab === 'finder' && adminToken && (
            <ProductFinderTab
              adminToken={adminToken}
              suppliers={suppliersList}
              refreshTrigger={finderRefreshKey}
              onViewOrder={(orderId) => {
                const match = orders.find((x) => x.id === orderId);
                if (match) setSelectedAdminInvoiceOrder(match);
                else setAdminTab('orders');
              }}
              onQuickBatchForProduct={(productId) => {
                setPreselectedBatchProductId(productId);
                setAdminTab('suppliers');
              }}
              onQuickMovementForProduct={(productId) => {
                const prod = products.find((x) => x.id === productId);
                if (prod) {
                  setMovementModalProduct(prod);
                  setMovementForm({
                    type: 'stock_in',
                    quantity: '5',
                    size: prod.sizes[0]?.size || '',
                    reason: '',
                  });
                }
              }}
            />
          )}

          {/* ========================================================================= */}
          {/* TAB: SUPPLIERS & PURCHASE BATCHES */}
          {/* ========================================================================= */}
          {adminTab === 'suppliers' && adminToken && (
            <SuppliersTab
              adminToken={adminToken}
              products={catalogProducts}
              suppliers={suppliersList}
              batches={batchesList}
              preselectedBatchProductId={preselectedBatchProductId}
              onClearPreselectedProduct={() => setPreselectedBatchProductId('')}
              onDataChanged={async () => {
                await refreshProducts();
                await fetchAdminData();
              }}
            />
          )}

          {/* ========================================================================= */}
          {/* TAB: PURCHASE & PROFIT REPORTS */}
          {/* ========================================================================= */}
          {adminTab === 'reports' && adminToken && (
            <ReportsTab adminToken={adminToken} refreshTrigger={finderRefreshKey} />
          )}

          {/* ========================================================================= */}
          {adminTab === 'add_product' && (
            <ProductEditor
              key={isEditingMode && editingProduct ? editingProduct.id : 'new-product'}
              product={isEditingMode ? editingProduct : null}
              token={adminToken}
              suppliers={suppliersList}
              onCancel={() => {
                resetProductForm();
                setAdminTab('products');
              }}
              onSaved={async (msg) => {
                showToast(msg);
                resetProductForm();
                await refreshProducts();
                await fetchAdminData();
                setAdminTab('products');
              }}
            />
          )}

          {/* ========================================================================= */}
          {/* TAB 4: PRICING & DISCOUNTS */}
          {/* ========================================================================= */}
          {adminTab === 'pricing' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="flex justify-between items-center pb-4 border-b border-[#E8E2D6]">
                <div>
                  <h2 className="text-2xl font-editorial font-bold text-[#181818]">
                    Pricing Strategies & Discount Rules
                  </h2>
                  <p className="text-xs text-[#666056] mt-0.5">
                    Analyze price spreads, profit margins, and promotional discounts across all atelier styles.
                  </p>
                </div>
                <button
                  onClick={openCreateCouponModal}
                  className="px-4 py-2 bg-[#181818] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Promo Coupon</span>
                </button>
              </div>

              {/* Pricing Overview Table */}
              <div className="bg-white rounded-xl border border-[#E8E2D6] shadow-xs overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#FAF8F5] text-[#524E47] uppercase tracking-wider border-b border-[#E8E2D6]">
                    <tr>
                      <th className="py-3 px-4">Garment</th>
                      <th className="py-3 px-4">Selling Price (₹)</th>
                      <th className="py-3 px-4">MRP (₹)</th>
                      <th className="py-3 px-4">Customer Savings (₹)</th>
                      <th className="py-3 px-4">Discount %</th>
                      <th className="py-3 px-4 text-right">Quick Edit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE9DF]">
                    {products.map((p) => {
                      const savings = Math.max(0, p.originalPrice - p.price);
                      const pct = p.originalPrice > p.price ? Math.round((savings / p.originalPrice) * 100) : 0;
                      return (
                        <tr key={p.id} className="hover:bg-[#FAF8F5]">
                          <td className="py-3 px-4 font-semibold text-[#181818]">{p.name}</td>
                          <td className="py-3 px-4 font-bold font-mono text-[#181818]">₹{p.price.toLocaleString('en-IN')}</td>
                          <td className="py-3 px-4 font-mono text-[#736E66]">₹{p.originalPrice.toLocaleString('en-IN')}</td>
                          <td className="py-3 px-4 font-mono text-emerald-800">₹{savings.toLocaleString('en-IN')}</td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${pct > 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                              {pct}% OFF
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() => startEditProduct(p)}
                              className="text-xs text-[#3D4E41] hover:underline font-semibold"
                            >
                              Edit Pricing
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 5: INVENTORY & STOCK */}
          {/* ========================================================================= */}
          {adminTab === 'inventory' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 pb-4 border-b border-[#E8E2D6]">
                <div>
                  <h2 className="text-2xl font-editorial font-bold text-[#181818]">
                    Inventory, Batches & Stock Ledger
                  </h2>
                  <p className="text-xs text-[#666056] mt-0.5">
                    Track size-wise & batch-wise stock, Low/Out alerts, Stock In/Out, Adjustments, and Returns.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <div className="inline-flex rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] p-0.5">
                    {[
                      ['stock', 'Size Stock'],
                      ['batches', `Batches (${batchesList.length})`],
                      ['ledger', `Ledger (${stockMovements.length})`],
                    ].map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setInventorySubTab(k as any)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                          inventorySubTab === k ? 'bg-[#181818] text-white' : 'text-[#524E47]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Low Stock & Out of Stock Alert Filter Bar */}
              {inventorySubTab === 'stock' && (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {[
                        ['all', `All Products (${catalogProducts.length})`],
                        [
                          'low',
                          `Low Stock (${catalogProducts.filter((p) => {
                            const s = p.sizes.reduce((a, x) => a + x.stock, 0);
                            return s > 0 && s <= 5;
                          }).length})`,
                        ],
                        [
                          'out',
                          `Out of Stock (${catalogProducts.filter((p) => p.sizes.reduce((a, x) => a + x.stock, 0) <= 0).length})`,
                        ],
                      ].map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setInventoryAlertFilter(k as any)}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${
                            inventoryAlertFilter === k
                              ? 'bg-[#7A3E36] text-white border-[#7A3E36]'
                              : 'bg-white text-[#524E47] border-[#D5CBB9] hover:bg-[#FAF8F5]'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    <div className="relative w-full sm:w-80">
                      <Search className="w-4 h-4 text-[#888073] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={inventorySearch}
                        onChange={(e) => setInventorySearch(e.target.value)}
                        placeholder="Search SKU, supplier code, name, supplier, colour..."
                        className="w-full pl-9 pr-3 py-2 text-xs border border-[#D5CBB9] rounded-lg bg-white focus:outline-none focus:border-[#181818]"
                      />
                    </div>
                  </div>

                  <div className="bg-white rounded-xl border border-[#E8E2D6] shadow-xs overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#FAF8F5] text-[#524E47] uppercase tracking-wider border-b border-[#E8E2D6]">
                        <tr>
                          <th className="py-3 px-4">Garment &amp; Codes</th>
                          <th className="py-3 px-4">Total Stock</th>
                          <th className="py-3 px-4">Size Breakdown</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFE9DF]">
                        {catalogProducts
                          .filter((p) => {
                            const totalStock = p.sizes.reduce((acc, s) => acc + s.stock, 0);
                            if (inventoryAlertFilter === 'low' && (totalStock <= 0 || totalStock > 5)) return false;
                            if (inventoryAlertFilter === 'out' && totalStock > 0) return false;
                            if (inventorySearch && !matchesAdminProductSearch(p, inventorySearch, suppliersList, batchesList)) {
                              return false;
                            }
                            return true;
                          })
                          .map((p) => {
                            const totalStock = p.sizes.reduce((acc, s) => acc + s.stock, 0);
                            return (
                              <tr key={p.id} className="hover:bg-[#FAF8F5]">
                                <td className="py-3 px-4">
                                  <span className="font-semibold block text-[#181818]">{p.name}</span>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                    <span className="text-[10px] font-mono text-[#7A3E36] font-bold">{p.sku}</span>
                                    {p.supplierProductCode && (
                                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#F5EFE2] text-[#6F5A32]">
                                        Sup: {p.supplierProductCode}
                                      </span>
                                    )}
                                    {p.supplierName && (
                                      <span className="text-[10px] text-[#736E66]">· {p.supplierName}</span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 px-4">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                      totalStock === 0
                                        ? 'bg-rose-100 text-rose-800'
                                        : totalStock <= 5
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-emerald-100 text-emerald-800'
                                    }`}
                                  >
                                    {totalStock} units {totalStock === 0 ? '· OUT' : totalStock <= 5 ? '· LOW' : ''}
                                  </span>
                                </td>
                                <td className="py-3 px-4 font-mono text-[11px] text-[#524E47]">
                                  {p.sizes.map((s) => `${s.size}:${s.stock}`).join('  ')}
                                </td>
                                <td className="py-3 px-4 text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openQuickStock(p)}
                                      className="px-2.5 py-1 text-xs border border-[#D5CBB9] bg-white rounded hover:bg-[#FAF8F5]"
                                    >
                                      Sizes
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setMovementModalProduct(p);
                                        setMovementForm({
                                          type: 'stock_in',
                                          quantity: '5',
                                          size: p.sizes[0]?.size || '',
                                          reason: '',
                                        });
                                      }}
                                      className="px-2.5 py-1 text-xs bg-[#181818] text-white rounded hover:bg-[#2C2C2C]"
                                    >
                                      Move / Return
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {inventorySubTab === 'batches' && (
                <div className="space-y-3">
                  <div className="relative w-full sm:w-80">
                    <Search className="w-4 h-4 text-[#888073] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={inventorySearch}
                      onChange={(e) => setInventorySearch(e.target.value)}
                      placeholder="Search batches by SKU, supplier code, product, supplier..."
                      className="w-full pl-9 pr-3 py-2 text-xs border border-[#D5CBB9] rounded-lg bg-white focus:outline-none focus:border-[#181818]"
                    />
                  </div>
                  <div className="bg-white rounded-xl border border-[#E8E2D6] shadow-xs overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#FAF8F5] text-[#524E47] uppercase border-b border-[#E8E2D6]">
                        <tr>
                          <th className="py-3 px-4">Batch ID</th>
                          <th className="py-3 px-4">Date</th>
                          <th className="py-3 px-4">SKU, Supplier Code &amp; Product</th>
                          <th className="py-3 px-4">Supplier / Shop</th>
                          <th className="py-3 px-4 text-right">Purchased</th>
                          <th className="py-3 px-4 text-right">Remaining</th>
                          <th className="py-3 px-4 text-right">Landed / Pc</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFE9DF]">
                        {(() => {
                          const q = inventorySearch.trim().toLowerCase();
                          const shownBatches = !q
                            ? batchesList
                            : batchesList.filter((b) => {
                                const prod = catalogProducts.find((p) => p.id === b.productId);
                                return (
                                  [b.id, b.productCode, b.productName, b.supplierName, b.supplierProductCode || '', b.shopName]
                                    .join(' ')
                                    .toLowerCase()
                                    .includes(q) ||
                                  (prod ? matchesAdminProductSearch(prod, q, suppliersList, batchesList) : false)
                                );
                              });
                          if (shownBatches.length === 0) {
                            return (
                              <tr>
                                <td colSpan={7} className="py-8 text-center text-[#736E66]">
                                  {batchesList.length === 0
                                    ? 'No purchase batches recorded yet. Use Suppliers & Batches to add a batch.'
                                    : 'No purchase batches match your search.'}
                                </td>
                              </tr>
                            );
                          }
                          return shownBatches.map((b) => {
                            const supCode =
                              b.supplierProductCode || catalogProducts.find((p) => p.id === b.productId)?.supplierProductCode;
                            return (
                              <tr key={b.id} className="hover:bg-[#FAF8F5]">
                                <td className="py-3 px-4 font-mono font-bold">{b.id}</td>
                                <td className="py-3 px-4">{b.purchaseDate}</td>
                                <td className="py-3 px-4">
                                  <span className="font-mono font-bold text-[#7A3E36]">{b.productCode}</span>{' '}
                                  {supCode && (
                                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#F5EFE2] text-[#6F5A32] mr-1">
                                      {supCode}
                                    </span>
                                  )}
                                  {b.productName}
                                </td>
                                <td className="py-3 px-4">
                                  {b.supplierName} · <span className="text-[#736E66]">{b.shopName}</span>
                                </td>
                                <td className="py-3 px-4 text-right tabular-nums">{b.quantityPurchased}</td>
                                <td className="py-3 px-4 text-right font-bold tabular-nums">{b.remainingQuantity}</td>
                                <td className="py-3 px-4 text-right tabular-nums">
                                  ₹{Math.round(b.landedCostPerUnit).toLocaleString('en-IN')}
                                </td>
                              </tr>
                            );
                          });
                        })()}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {inventorySubTab === 'ledger' && (
                <div className="bg-white rounded-xl border border-[#E8E2D6] shadow-xs overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#FAF8F5] text-[#524E47] uppercase border-b border-[#E8E2D6]">
                      <tr>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">SKU & Product</th>
                        <th className="py-3 px-4">Type</th>
                        <th className="py-3 px-4 text-right">Qty Change</th>
                        <th className="py-3 px-4">Reason / Ref</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFE9DF]">
                      {stockMovements.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-[#736E66]">
                            No stock movements recorded yet.
                          </td>
                        </tr>
                      ) : (
                        stockMovements.map((m) => (
                          <tr key={m.id} className="hover:bg-[#FAF8F5]">
                            <td className="py-3 px-4 text-[11px]">{m.createdAt.slice(0, 16).replace('T', ' ')}</td>
                            <td className="py-3 px-4">
                              <span className="font-mono font-bold text-[#7A3E36]">{m.productCode}</span>{' '}
                              {m.productName}
                            </td>
                            <td className="py-3 px-4 uppercase font-mono text-[10px]">{m.type.replace(/_/g, ' ')}</td>
                            <td
                              className={`py-3 px-4 text-right font-bold tabular-nums ${
                                m.quantityDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                            </td>
                            <td className="py-3 px-4 text-[#524E47]">{m.reason}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 6: CUSTOMER ORDERS */}
          {/* ========================================================================= */}
          {adminTab === 'orders' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E8E2D6]">
                <div>
                  <h2 className="text-2xl font-editorial font-bold text-[#181818]">
                    Orders & Logistics Fulfillment ({activeOrdersCount})
                  </h2>
                  <p className="text-xs text-[#666056] mt-0.5">
                    Assign Indian couriers (Delhivery, Blue Dart, DTDC), update tracking numbers, and view customer addresses.
                  </p>
                </div>

                {/* Active vs Archived/Deleted Orders View Switcher */}
                <div className="inline-flex rounded-xl border border-[#D5CBB9] bg-[#FAF8F5] p-1 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setOrderViewMode('active');
                      if (orderStatusFilter === 'archived') setOrderStatusFilter('all');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      orderViewMode === 'active' && orderStatusFilter !== 'archived'
                        ? 'bg-[#181818] text-white'
                        : 'text-[#524E47] hover:text-[#181818]'
                    }`}
                  >
                    Active Orders ({activeOrdersCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOrderViewMode('archived');
                      setOrderStatusFilter('archived');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      orderViewMode === 'archived' || orderStatusFilter === 'archived'
                        ? 'bg-rose-700 text-white'
                        : 'text-[#524E47] hover:text-[#181818]'
                    }`}
                  >
                    Archived / Deleted ({archivedOrdersCount})
                  </button>
                </div>
              </div>

              {(orderViewMode === 'archived' || orderStatusFilter === 'archived') && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <span>
                    Showing <strong>Archived / Deleted Orders</strong>. Restoring returns an order to Active Orders. Permanent deletion removes the order while preserving payment &amp; tax audit records.
                  </span>
                </div>
              )}

              {/* Order Filters */}
              <div className="bg-white p-4 rounded-xl border border-[#E8E2D6] shadow-xs flex flex-col sm:flex-row gap-3 items-center justify-between">
                <div className="relative w-full sm:w-96">
                  <Search className="w-4 h-4 text-[#888073] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Search by Invoice No, Order ID, customer, tracking..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-[#D5CBB9] rounded-lg bg-[#FAF8F5] focus:bg-white focus:outline-none"
                  />
                </div>

                <select
                  value={orderStatusFilter}
                  onChange={(e) => {
                    const next = e.target.value;
                    setOrderStatusFilter(next);
                    setOrderViewMode(next === 'archived' ? 'archived' : 'active');
                  }}
                  className="px-3 py-2 border border-[#D5CBB9] rounded-lg bg-[#FAF8F5] text-xs font-medium w-full sm:w-auto"
                >
                  <option value="all">All Active Orders</option>
                  <option value="cod-outstanding">COD — Outstanding Amount</option>
                  <option value="cod-paid">COD — Paid & Settled</option>
                  <option value="placed">Placed</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="processing">Processing</option>
                  <option value="shipped">Shipped</option>
                  <option value="out for delivery">Out for Delivery</option>
                  <option value="delivered">Delivered</option>
                  <option value="archived">Archived / Deleted Orders ({archivedOrdersCount})</option>
                </select>
              </div>

              {/* Bulk Documents Bar (Tax Invoices & Courier Labels) */}
              <div className="bg-[#FAF8F5] p-3.5 rounded-xl border border-[#E8E2D6] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-[#524E47]">
                  <span className="font-semibold text-[#181818]">
                    {selectedOrderIds.length} selected
                  </span>
                  {selectedOrderIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedOrderIds([])}
                      className="text-[11px] underline text-[#736E66] hover:text-[#181818]"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={selectedOrderIds.length === 0 || !!bulkPdfLoading}
                    onClick={() => handleBulkOrderPdf('labels_single')}
                    className="px-3 py-1.5 rounded-lg bg-[#181818] text-white font-semibold hover:bg-[#2C2C2C] disabled:opacity-40 cursor-pointer"
                  >
                    {bulkPdfLoading === 'labels_single' ? 'Generating...' : 'Print Labels (4×6)'}
                  </button>
                  <button
                    type="button"
                    disabled={selectedOrderIds.length === 0 || !!bulkPdfLoading}
                    onClick={() => handleBulkOrderPdf('labels_a4')}
                    className="px-3 py-1.5 rounded-lg bg-white border border-[#D5CBB9] text-[#181818] font-semibold hover:bg-[#F0EAE1] disabled:opacity-40 cursor-pointer"
                  >
                    {bulkPdfLoading === 'labels_a4' ? 'Generating...' : 'Print Labels (A4 2×2)'}
                  </button>
                  <button
                    type="button"
                    disabled={selectedOrderIds.length === 0 || !!bulkPdfLoading}
                    onClick={() => handleBulkOrderPdf('invoices')}
                    className="px-3 py-1.5 rounded-lg bg-white border border-[#D5CBB9] text-[#181818] font-semibold hover:bg-[#F0EAE1] disabled:opacity-40 cursor-pointer"
                  >
                    {bulkPdfLoading === 'invoices' ? 'Generating...' : 'Print Invoices (A4)'}
                  </button>
                  <button
                    type="button"
                    disabled={selectedOrderIds.length === 0 || !!bulkPdfLoading}
                    onClick={() => handleBulkOrderPdf('documents')}
                    className="px-3 py-1.5 rounded-lg bg-[#8F774B] text-white font-semibold hover:bg-[#7D663E] disabled:opacity-40 cursor-pointer"
                  >
                    {bulkPdfLoading === 'documents' ? 'Generating...' : 'Print Both Documents'}
                  </button>
                </div>
              </div>

              {/* Orders Table */}
              <div className="bg-white rounded-xl border border-[#E8E2D6] shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#FAF8F5] text-[#524E47] uppercase tracking-wider border-b border-[#E8E2D6]">
                      <tr>
                        <th className="py-3 px-3 w-8">
                          <input
                            type="checkbox"
                            aria-label="Select all visible orders"
                            checked={
                              filteredOrders.length > 0 &&
                              filteredOrders.every((o) => selectedOrderIds.includes(o.id))
                            }
                            onChange={toggleAllFilteredOrders}
                            className="w-3.5 h-3.5 accent-[#181818] cursor-pointer"
                          />
                        </th>
                        <th className="py-3 px-4">Order ID & Date</th>
                        <th className="py-3 px-4">Invoice No</th>
                        <th className="py-3 px-4">Customer Details</th>
                        <th className="py-3 px-4">Garments Ordered</th>
                        <th className="py-3 px-4">Total Amount</th>
                        <th className="py-3 px-4">Payment</th>
                        <th className="py-3 px-4">Courier & AWB</th>
                        <th className="py-3 px-4">Fulfillment Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFE9DF]">
                      {filteredOrders.map((o) => (
                        <tr key={o.id} className="hover:bg-[#FAF8F5]">
                          <td className="py-3 px-3">
                            <input
                              type="checkbox"
                              aria-label={`Select order ${o.id}`}
                              checked={selectedOrderIds.includes(o.id)}
                              onChange={() => toggleOrderSelection(o.id)}
                              className="w-3.5 h-3.5 accent-[#181818] cursor-pointer"
                            />
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => setDetailOrder(o)}
                              className="font-mono font-bold block text-[#181818] hover:text-[#8F774B] underline-offset-2 hover:underline text-left cursor-pointer"
                              title="Open Order Detail & Dispatch Info"
                            >
                              {o.id}
                            </button>
                            <span className="text-[10px] text-[#888073]">
                              {new Date(o.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-mono font-bold text-xs text-[#8F774B] block">
                              {o.invoiceNumber || `INV-2026-${o.id.replace('SWL-2026-', '')}`}
                            </span>
                            <span className="text-[9px] text-[#888073] uppercase tracking-wider">Tax Invoice</span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-semibold block text-[#181818]">{o.customer.name}</span>
                            <span className="text-[11px] text-[#736E66]">{o.customer.phone}</span>
                            <span className="text-[10px] text-[#888073] block truncate max-w-[180px]">
                              {o.shippingAddress.city}, {o.shippingAddress.state} ({o.shippingAddress.pincode})
                            </span>
                          </td>
                          <td className="py-3 px-4 max-w-[220px]">
                            <span className="font-medium text-[#181818] block truncate">
                              {o.items.map((it) => `${it.product.name} (${it.size}×${it.quantity})`).join(', ')}
                            </span>
                            <span className="text-[10px] font-mono font-bold text-[#7A3E36] block truncate">
                              SKU: {o.items.map((it) => it.product.sku || it.product.id).join(', ')}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-bold tabular-nums text-[#181818]">
                            ₹{o.total.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold capitalize ${
                                o.paymentStatus === 'paid'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {o.paymentMethod.toUpperCase()} · {o.paymentStatus}
                            </span>
                            {o.razorpayPaymentId && (
                              <span className="block font-mono text-[9px] text-[#736E66] mt-0.5" title={o.razorpayPaymentId}>
                                ID: {o.razorpayPaymentId}
                              </span>
                            )}
                            {o.paymentMethod === 'cod' && o.paymentStatus !== 'paid' && (
                              <span className="block text-[10px] text-amber-900 font-semibold mt-0.5">
                                Collect: ₹{o.total.toLocaleString('en-IN')}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-semibold text-[#181818] block">{o.courierName || 'Unassigned'}</span>
                            <span className="font-mono text-[10px] text-[#524E47]">{o.trackingNumber || 'Pending'}</span>
                          </td>
                          <td className="py-3 px-4 space-y-1">
                            <span className="inline-block px-2.5 py-1 rounded text-xs font-semibold bg-[#FAF8F5] text-[#181818] border border-[#DDD4C5]">
                              {o.status}
                            </span>
                            {(o.returnRequested || (o.returnStatus && o.returnStatus !== 'none')) && (
                              <div className="text-[10px]">
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold capitalize">
                                  Return: {o.returnStatus || 'requested'}
                                </span>
                                {o.returnStatus !== 'restocked' && !o.stockRestored && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const res = await fetch(`/api/admin/orders/${o.id}/return-decision`, {
                                        method: 'POST',
                                        headers: {
                                          'Content-Type': 'application/json',
                                          Authorization: `Bearer ${adminToken}`,
                                        },
                                        body: JSON.stringify({ decision: 'restocked' }),
                                      });
                                      if (res.ok) {
                                        showToast(`Return restocked & stock updated for ${o.id}`);
                                        await refreshProducts();
                                        await fetchAdminData();
                                      }
                                    }}
                                    className="ml-1 underline text-[#3D4E41] font-semibold"
                                  >
                                    Restock
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                onClick={() => setDetailOrder(o)}
                                title="Order Details & Courier/AWB"
                                className="px-2 py-1 text-[11px] font-semibold bg-white border border-[#D5CBB9] text-[#524E47] hover:text-[#181818] hover:bg-[#FAF8F5] rounded transition-colors inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3 h-3" />
                                <span>Details</span>
                              </button>
                              <button
                                onClick={() => {
                                  setSelectedAdminDocMode('both');
                                  setSelectedAdminInvoiceOrder(o);
                                }}
                                title="Preview & Print 2 Pages: Page 1 Tax Invoice (A4) + Page 2 Courier Label (4×6)"
                                className="p-1.5 bg-[#8F774B] text-white hover:bg-[#7D663E] rounded transition-colors cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAdminDownloadBoth(o)}
                                disabled={adminDownloadingPdfId === `${o.id}-both`}
                                title="Download 2-Page PDF: Page 1 Tax Invoice (A4) + Page 2 Courier Label (4×6)"
                                className="px-2 py-1 text-[11px] font-semibold bg-[#8F774B] text-white hover:bg-[#7D663E] rounded transition-colors disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                <span>{adminDownloadingPdfId === `${o.id}-both` ? 'Generating...' : 'Print Both (2 Pages)'}</span>
                              </button>
                              <button
                                onClick={() => handleAdminDownloadPdf(o)}
                                disabled={adminDownloadingPdfId === o.id}
                                title="Print Tax Invoice only (1 Page · A4 210×297 mm)"
                                className="px-2 py-1 text-[11px] font-semibold bg-[#FAF8F5] border border-[#D5CBB9] text-[#181818] hover:bg-[#E8E2D6] rounded transition-colors disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                <span>Tax Invoice (A4)</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAdminDownloadLabel(o)}
                                disabled={adminDownloadingPdfId === `${o.id}-label`}
                                title="Print Courier Label only (1 Page · 4×6 in / 100×150 mm)"
                                className="px-2 py-1 text-[11px] font-semibold bg-white border border-[#181818] text-[#181818] hover:bg-[#FAF8F5] rounded transition-colors disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Truck className="w-3 h-3" />
                                <span>Courier Label (4×6)</span>
                              </button>
                              {!o.archivedAt ? (
                                <>
                                  <button
                                    onClick={() => openOrderFulfillmentModal(o)}
                                    className="px-2.5 py-1.5 text-xs bg-[#181818] text-white rounded font-semibold hover:bg-[#2C2C2C]"
                                  >
                                    Fulfill
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setArchiveTargetOrder(o)}
                                    title="Delete Order"
                                    aria-label={`Delete order ${o.id}`}
                                    className="p-1.5 bg-rose-600 text-white hover:bg-rose-700 rounded transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleRestoreOrder(o)}
                                    disabled={restoringOrderId === o.id}
                                    title="Restore Order"
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-emerald-700 text-white rounded font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>{restoringOrderId === o.id ? 'Restoring...' : 'Restore'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setPermanentDeleteOrder(o)}
                                    title="Permanent Delete"
                                    aria-label={`Permanently delete archived order ${o.id}`}
                                    className="p-1.5 bg-rose-700 text-white hover:bg-rose-800 rounded transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 7: PAYMENT GATEWAY */}
          {/* ========================================================================= */}
          {adminTab === 'payments' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              {/* Header with Title and Mode/Status badge */}
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 pb-4 border-b border-[#E8E2D6]">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-2xl font-editorial font-bold text-[#181818]">
                      Razorpay Settings & Gateway Management
                    </h2>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 ${
                        !rzpConfig?.enabled
                          ? 'bg-zinc-200 text-zinc-700'
                          : rzpConfig?.mode === 'live'
                          ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                          : 'bg-amber-100 text-amber-900 border border-amber-300'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          !rzpConfig?.enabled
                            ? 'bg-zinc-500'
                            : rzpConfig?.mode === 'live'
                            ? 'bg-emerald-600 animate-pulse'
                            : 'bg-amber-600'
                        }`}
                      />
                      {!rzpConfig?.enabled
                        ? 'Gateway Paused'
                        : rzpConfig?.mode === 'live'
                        ? 'Live Production Active'
                        : 'Test Sandbox Mode'}
                    </span>
                  </div>
                  <p className="text-xs text-[#666056] mt-1">
                    Manage Razorpay Standard Checkout credentials, test/live environments, HMAC webhooks, and payment transaction audits.
                  </p>
                </div>

                {/* Quick Gateway Actions */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleEnableRazorpay}
                    disabled={rzpSaving}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer ${
                      rzpConfig?.enabled
                        ? 'bg-white border border-[#D5CBB9] text-[#736E66] hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200'
                        : 'bg-emerald-700 text-white hover:bg-emerald-800'
                    }`}
                  >
                    <Power className="w-3.5 h-3.5" />
                    {rzpConfig?.enabled ? 'Disable Razorpay' : 'Enable Razorpay'}
                  </button>
                </div>
              </div>

              {/* Navigation Subtabs: Settings vs Transactions */}
              <div className="flex items-center gap-2 border-b border-[#E8E2D6]">
                <button
                  type="button"
                  onClick={() => setPaymentSubTab('settings')}
                  className={`pb-3 px-4 text-xs font-medium border-b-2 flex items-center gap-2 transition-colors cursor-pointer ${
                    paymentSubTab === 'settings'
                      ? 'border-[#181818] text-[#181818] font-bold'
                      : 'border-transparent text-[#736E66] hover:text-[#181818]'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Razorpay Configuration
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaymentSubTab('transactions');
                    fetchPayments();
                  }}
                  className={`pb-3 px-4 text-xs font-medium border-b-2 flex items-center gap-2 transition-colors cursor-pointer ${
                    paymentSubTab === 'transactions'
                      ? 'border-[#181818] text-[#181818] font-bold'
                      : 'border-transparent text-[#736E66] hover:text-[#181818]'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  Payment Transactions & Refunds
                  {paymentsList.length > 0 && (
                    <span className="px-1.5 py-0.2 bg-[#F0ECE1] text-[#524E47] rounded-full text-[10px] font-mono font-bold">
                      {paymentsList.length}
                    </span>
                  )}
                </button>
              </div>

              {/* SUBTAB 1: RAZORPAY CONFIGURATION */}
              {paymentSubTab === 'settings' && (
                <div className="space-y-6">
                  {/* Test Connection Banner */}
                  {rzpTestResult && (
                    <div
                      className={`p-4 rounded-xl border text-xs flex items-start justify-between gap-3 animate-in fade-in ${
                        rzpTestResult.success
                          ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                          : 'bg-rose-50/80 border-rose-200 text-rose-950'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {rzpTestResult.success ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                        )}
                        <div>
                          <p className="font-semibold">{rzpTestResult.message || (rzpTestResult.success ? 'Connection Successful' : 'Connection Failed')}</p>
                          {rzpTestResult.error && <p className="text-[11px] text-rose-800 mt-0.5 font-mono">{rzpTestResult.error}</p>}
                          {rzpTestResult.details && (
                            <div className="flex items-center gap-3 mt-1.5 text-[11px] font-mono text-[#524E47]">
                              <span>Mode: {rzpTestResult.details.mode}</span>
                              <span>Key: {rzpTestResult.details.keyId}</span>
                              <span>Status: {rzpTestResult.details.status}</span>
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRzpTestResult(null)}
                        className="text-[#736E66] hover:text-[#181818] p-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Warning banner when credentials are not configured */}
                  {!rzpConfig?.isConfigured && (
                    <div className="p-4 rounded-xl border border-amber-300 bg-amber-50 text-xs text-amber-950 space-y-2">
                      <div className="flex items-center gap-2 font-bold text-sm text-amber-900">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>Razorpay API Credentials Required for Genuine Dashboard Transactions</span>
                      </div>
                      <p className="text-amber-800 leading-relaxed">
                        To process real orders that appear in your official <strong>Razorpay Dashboard</strong> (<a href="https://dashboard.razorpay.com" target="_blank" rel="noopener noreferrer" className="underline font-semibold">dashboard.razorpay.com</a>), you must configure your genuine Razorpay Test Key ID (<code className="bg-amber-100 px-1 py-0.5 rounded font-mono font-bold">rzp_test_...</code>) and matching Key Secret below.
                      </p>
                      <div className="text-[11px] bg-white/70 p-2.5 rounded border border-amber-200 text-amber-900 space-y-1">
                        <p className="font-semibold">How to get your Test Credentials:</p>
                        <ol className="list-decimal list-inside space-y-0.5 text-amber-800">
                          <li>Log in to <a href="https://dashboard.razorpay.com/app/keys" target="_blank" rel="noopener noreferrer" className="underline font-semibold text-blue-800">Razorpay Dashboard &gt; API Keys</a></li>
                          <li>Ensure the top toggle is set to <strong>Test Mode</strong></li>
                          <li>Click <strong>Generate Test Key</strong> (or regenerate if needed)</li>
                          <li>Paste the Key ID and Key Secret below and click <strong>Save Configuration</strong>, then click <strong>Test Connection</strong></li>
                        </ol>
                      </div>
                    </div>
                  )}

                  <form onSubmit={handleSaveRazorpayConfig} className="space-y-6">
                    {/* Status & Mode Card */}
                    <div className="bg-white rounded-xl border border-[#E8E2D6] p-5 shadow-xs space-y-4">
                      <div className="flex items-center justify-between border-b border-[#F0ECE1] pb-3">
                        <div>
                          <h3 className="font-editorial text-base font-bold text-[#181818]">
                            Gateway Operating Mode
                          </h3>
                          <p className="text-xs text-[#736E66]">
                            Toggle between simulated sandbox testing and real Indian rupee (₹) transactions.
                          </p>
                        </div>
                        <div className="flex items-center gap-1 bg-[#FAF8F5] p-1 rounded-lg border border-[#E8E2D6]">
                          <button
                            type="button"
                            onClick={() => setRzpModeInput('test')}
                            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                              rzpModeInput === 'test'
                                ? 'bg-[#181818] text-white shadow-xs'
                                : 'text-[#736E66] hover:text-[#181818]'
                            }`}
                          >
                            Test Mode (Sandbox)
                          </button>
                          <button
                            type="button"
                            onClick={() => setRzpModeInput('live')}
                            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                              rzpModeInput === 'live'
                                ? 'bg-emerald-800 text-white shadow-xs'
                                : 'text-[#736E66] hover:text-[#181818]'
                            }`}
                          >
                            Live Mode (Production)
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        <div
                          className={`p-3.5 rounded-lg border transition-all ${
                            rzpModeInput === 'test'
                              ? 'bg-amber-50/60 border-amber-300/80 text-amber-950'
                              : 'bg-[#FAF8F5] border-[#E8E2D6] text-[#736E66]'
                          }`}
                        >
                          <div className="font-semibold mb-1 flex items-center gap-1.5">
                            <Shield className="w-3.5 h-3.5 text-amber-700" />
                            Test Sandbox Mode
                          </div>
                          <p className="text-[11px] leading-relaxed">
                            Simulates customer transactions without charging real currency. Uses test card numbers and mock UPI IDs. Keys start with <code className="font-mono font-bold">rzp_test_</code>.
                          </p>
                        </div>

                        <div
                          className={`p-3.5 rounded-lg border transition-all ${
                            rzpModeInput === 'live'
                              ? 'bg-emerald-50/60 border-emerald-300/80 text-emerald-950'
                              : 'bg-[#FAF8F5] border-[#E8E2D6] text-[#736E66]'
                          }`}
                        >
                          <div className="font-semibold mb-1 flex items-center gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                            Live Production Mode
                          </div>
                          <p className="text-[11px] leading-relaxed">
                            Connects to official Razorpay production rails for real INR settlements into your designated merchant bank account. Keys start with <code className="font-mono font-bold">rzp_live_</code>.
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* API Credentials Card */}
                    <div className="bg-white rounded-xl border border-[#E8E2D6] p-5 shadow-xs space-y-4">
                      <div className="border-b border-[#F0ECE1] pb-3">
                        <h3 className="font-editorial text-base font-bold text-[#181818]">
                          API Key Credentials
                        </h3>
                        <p className="text-xs text-[#736E66]">
                          Configure your Razorpay API Key ID and Key Secret from your Razorpay Dashboard.
                        </p>
                      </div>

                      <div className="space-y-4 text-xs">
                        {/* Key ID Field */}
                        <div>
                          <label className="block mb-1.5 font-semibold text-[#181818]">
                            Razorpay Key ID *
                          </label>
                          <div className="relative">
                            <input
                              type="text"
                              value={rzpKeyIdInput}
                              onChange={(e) => setRzpKeyIdInput(e.target.value)}
                              placeholder={
                                rzpModeInput === 'live'
                                  ? 'rzp_live_xxxxxxxxxxxxxxxx'
                                  : 'rzp_test_xxxxxxxxxxxxxxxx'
                              }
                              required
                              className="w-full px-3.5 py-2.5 border border-[#D5CBB9] rounded-lg bg-white font-mono text-xs text-[#181818] focus:outline-none focus:border-[#181818]"
                            />
                            <Key className="w-4 h-4 text-[#888073] absolute right-3 top-3 pointer-events-none" />
                          </div>
                          <p className="text-[11px] text-[#736E66] mt-1">
                            Public identifier passed to the Razorpay Standard Checkout SDK. (Begins with <code className="font-mono font-bold">rzp_{rzpModeInput}_</code>)
                          </p>
                        </div>

                        {/* Key Secret Field */}
                        <div>
                          <div className="flex justify-between items-center mb-1.5">
                            <label className="font-semibold text-[#181818]">
                              Razorpay Key Secret
                            </label>
                            {rzpConfig?.hasKeySecret && (
                              <span className="text-[10px] bg-emerald-100 text-emerald-900 font-semibold px-2 py-0.5 rounded flex items-center gap-1">
                                <Check className="w-3 h-3" /> Configured on Server
                              </span>
                            )}
                          </div>
                          <div className="relative">
                            <input
                              type={showKeySecret ? 'text' : 'password'}
                              value={rzpKeySecretInput}
                              onChange={(e) => setRzpKeySecretInput(e.target.value)}
                              placeholder={
                                rzpConfig?.hasKeySecret
                                  ? '•••••••••••••••••••••••••••••••• (Leave blank to keep current secret)'
                                  : 'Enter Razorpay Key Secret'
                              }
                              autoComplete="off"
                              className="w-full px-3.5 py-2.5 border border-[#D5CBB9] rounded-lg bg-white font-mono text-xs text-[#181818] pr-10 focus:outline-none focus:border-[#181818]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowKeySecret(!showKeySecret)}
                              className="absolute right-3 top-2.5 text-[#736E66] hover:text-[#181818] p-0.5 cursor-pointer"
                            >
                              {showKeySecret ? <Lock className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                          <p className="text-[11px] text-[#736E66] mt-1">
                            Never transmitted back to the browser once saved. Used strictly server-side for cryptographic HMAC-SHA256 payment signature verification.
                          </p>
                        </div>

                        {/* Webhook Secret Field */}
                        <div>
                          <div className="flex justify-between items-center mb-1.5">
                            <label className="font-semibold text-[#181818]">
                              Webhook Secret (HMAC Validation)
                            </label>
                            {rzpConfig?.hasWebhookSecret && (
                              <span className="text-[10px] bg-emerald-100 text-emerald-900 font-semibold px-2 py-0.5 rounded flex items-center gap-1">
                                <Check className="w-3 h-3" /> Configured on Server
                              </span>
                            )}
                          </div>
                          <div className="relative">
                            <input
                              type={showWebhookSecret ? 'text' : 'password'}
                              value={rzpWebhookSecretInput}
                              onChange={(e) => setRzpWebhookSecretInput(e.target.value)}
                              placeholder={
                                rzpConfig?.hasWebhookSecret
                                  ? '•••••••••••••••••••••••••••••••• (Leave blank to keep current secret)'
                                  : 'Enter Webhook Secret created in Razorpay Dashboard'
                              }
                              autoComplete="off"
                              className="w-full px-3.5 py-2.5 border border-[#D5CBB9] rounded-lg bg-white font-mono text-xs text-[#181818] pr-10 focus:outline-none focus:border-[#181818]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowWebhookSecret(!showWebhookSecret)}
                              className="absolute right-3 top-2.5 text-[#736E66] hover:text-[#181818] p-0.5 cursor-pointer"
                            >
                              {showWebhookSecret ? <Lock className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                          <p className="text-[11px] text-[#736E66] mt-1">
                            Verifies incoming HTTP webhooks from Razorpay using timing-safe HMAC SHA-256 validation to prevent fraudulent callback spoofing.
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Webhook Endpoint Instructions Card */}
                    <div className="bg-[#FAF8F5] rounded-xl border border-[#E8E2D6] p-5 shadow-xs space-y-3">
                      <div>
                        <h3 className="font-editorial text-base font-bold text-[#181818] flex items-center gap-2">
                          <CheckCheck className="w-4 h-4 text-emerald-700" />
                          Webhook Listener Configuration
                        </h3>
                        <p className="text-xs text-[#736E66] mt-0.5">
                          Copy this URL into your Razorpay Dashboard under{' '}
                          <span className="font-semibold text-[#181818]">Settings &gt; Webhooks</span>:
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          readOnly
                          value={
                            rzpConfig?.webhookUrl ||
                            (typeof window !== 'undefined'
                              ? `${window.location.origin}/api/razorpay/webhook`
                              : '/api/razorpay/webhook')
                          }
                          className="w-full px-3.5 py-2 border border-[#D5CBB9] rounded-lg bg-white font-mono text-xs text-[#181818] select-all"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const url =
                              rzpConfig?.webhookUrl ||
                              `${window.location.origin}/api/razorpay/webhook`;
                            navigator.clipboard.writeText(url);
                            setRzpCopiedWebhook(true);
                            setTimeout(() => setRzpCopiedWebhook(false), 2500);
                            showToast('Webhook URL copied to clipboard');
                          }}
                          className="px-3.5 py-2 bg-white border border-[#D5CBB9] rounded-lg text-xs font-semibold text-[#181818] hover:bg-[#FAF8F5] shrink-0 flex items-center gap-1.5 cursor-pointer"
                        >
                          {rzpCopiedWebhook ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          {rzpCopiedWebhook ? 'Copied' : 'Copy URL'}
                        </button>
                      </div>

                      <div className="bg-white p-3 rounded-lg border border-[#E8E2D6] text-[11px] text-[#524E47] space-y-1">
                        <span className="font-semibold text-[#181818]">Recommended Webhook Subscriptions:</span>
                        <ul className="list-disc list-inside space-y-0.5 text-[#666056]">
                          <li><code className="font-mono font-semibold text-[#181818]">payment.captured</code>: Confirms customer payment capture and marks order as paid.</li>
                          <li><code className="font-mono font-semibold text-[#181818]">payment.failed</code>: Logs customer payment decline reasons without updating order.</li>
                          <li><code className="font-mono font-semibold text-[#181818]">refund.processed</code>: Updates payment and order records upon refund settlement.</li>
                        </ul>
                      </div>
                    </div>

                    {/* Submit & Action Buttons */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <div className="text-[11px] text-[#888073]">
                        {rzpConfig?.updatedAt && (
                          <span>Last updated: {new Date(rzpConfig.updatedAt).toLocaleString('en-GB')}</span>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={handleTestConnection}
                          disabled={rzpTesting}
                          className="px-4 py-2.5 bg-white border border-[#D5CBB9] rounded-lg text-xs font-semibold text-[#181818] hover:bg-[#FAF8F5] flex items-center gap-2 cursor-pointer transition-colors"
                        >
                          <RotateCcw className={`w-3.5 h-3.5 ${rzpTesting ? 'animate-spin' : ''}`} />
                          {rzpTesting ? 'Testing Connection...' : 'Test Connection'}
                        </button>

                        <button
                          type="submit"
                          disabled={rzpSaving}
                          className="px-6 py-2.5 bg-[#181818] text-white rounded-lg text-xs font-semibold uppercase tracking-wider hover:bg-[#2C2C2C] flex items-center gap-2 cursor-pointer transition-colors shadow-xs"
                        >
                          {rzpSaving ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              Saving...
                            </>
                          ) : (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              Save Configuration
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              )}

              {/* SUBTAB 2: PAYMENT TRANSACTIONS & REFUNDS */}
              {paymentSubTab === 'transactions' && (
                <div className="space-y-6">
                  {/* KPI Metrics Strip */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="bg-white p-4 rounded-xl border border-[#E8E2D6] shadow-xs">
                      <span className="text-[11px] font-semibold text-[#736E66] uppercase tracking-wider block">
                        Captured Revenue
                      </span>
                      <span className="text-xl font-editorial font-bold text-[#181818] block mt-1">
                        ₹{(paymentsMetrics?.totalVolume ?? orders.filter(o => o.paymentStatus === 'paid').reduce((s, o) => s + o.total, 0)).toLocaleString('en-IN')}
                      </span>
                      <span className="text-[10px] text-emerald-800 font-semibold mt-1 block">
                        {paymentsMetrics?.capturedCount ?? orders.filter(o => o.paymentStatus === 'paid').length} captured transactions
                      </span>
                    </div>

                    <div className="bg-white p-4 rounded-xl border border-[#E8E2D6] shadow-xs">
                      <span className="text-[11px] font-semibold text-[#736E66] uppercase tracking-wider block">
                        Pending Clearance
                      </span>
                      <span className="text-xl font-editorial font-bold text-[#181818] block mt-1">
                        {paymentsMetrics?.pendingCount ?? orders.filter(o => o.paymentStatus === 'pending').length}
                      </span>
                      <span className="text-[10px] text-amber-800 font-semibold mt-1 block">
                        Awaiting doorstep COD / Gateway webhook
                      </span>
                    </div>

                    <div className="bg-white p-4 rounded-xl border border-[#E8E2D6] shadow-xs">
                      <span className="text-[11px] font-semibold text-[#736E66] uppercase tracking-wider block">
                        Total Refunds
                      </span>
                      <span className="text-xl font-editorial font-bold text-[#181818] block mt-1">
                        ₹{(paymentsMetrics?.totalRefunded ?? 0).toLocaleString('en-IN')}
                      </span>
                      <span className="text-[10px] text-rose-800 font-semibold mt-1 block">
                        {paymentsMetrics?.refundedCount ?? 0} refunded orders
                      </span>
                    </div>

                    <div className="bg-white p-4 rounded-xl border border-[#E8E2D6] shadow-xs">
                      <span className="text-[11px] font-semibold text-[#736E66] uppercase tracking-wider block">
                        Total Settlements
                      </span>
                      <span className="text-xl font-editorial font-bold text-[#181818] block mt-1">
                        {paymentsMetrics?.totalTransactions ?? paymentsList.length}
                      </span>
                      <span className="text-[10px] text-[#736E66] font-semibold mt-1 block">
                        Lifetime payment audits
                      </span>
                    </div>
                  </div>

                  {/* Search & Filter Bar */}
                  <div className="bg-white p-4 rounded-xl border border-[#E8E2D6] shadow-xs space-y-3">
                    <div className="flex flex-col sm:flex-row gap-3 justify-between items-center">
                      <div className="relative w-full sm:w-80">
                        <Search className="w-4 h-4 text-[#888073] absolute left-3 top-3 pointer-events-none" />
                        <input
                          type="text"
                          value={paymentSearchQuery}
                          onChange={(e) => {
                            setPaymentSearchQuery(e.target.value);
                            fetchPayments(paymentStatusFilter, e.target.value);
                          }}
                          placeholder="Search Payment ID, Order ID, Customer..."
                          className="w-full pl-9 pr-3 py-2 border border-[#D5CBB9] rounded-lg text-xs bg-white text-[#181818] placeholder-[#888073] focus:outline-none focus:border-[#181818]"
                        />
                      </div>

                      {/* Status Filter Tabs */}
                      <div className="flex items-center gap-1 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
                        {(['all', 'captured', 'pending', 'failed', 'refunded'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => {
                              setPaymentStatusFilter(st);
                              fetchPayments(st, paymentSearchQuery);
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
                              paymentStatusFilter === st
                                ? 'bg-[#181818] text-white shadow-xs'
                                : 'text-[#736E66] hover:bg-[#FAF8F5] hover:text-[#181818]'
                            }`}
                          >
                            {st === 'all' ? 'All' : st}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Transactions Table */}
                  <div className="bg-white rounded-xl border border-[#E8E2D6] shadow-xs overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-[#FAF8F5] text-[#524E47] uppercase tracking-wider border-b border-[#E8E2D6]">
                          <tr>
                            <th className="py-3 px-4 font-semibold">Payment ID</th>
                            <th className="py-3 px-4 font-semibold">Order ID</th>
                            <th className="py-3 px-4 font-semibold">Customer</th>
                            <th className="py-3 px-4 font-semibold">Method</th>
                            <th className="py-3 px-4 font-semibold">Amount</th>
                            <th className="py-3 px-4 font-semibold">Payment Status</th>
                            <th className="py-3 px-4 font-semibold">Transaction Date</th>
                            <th className="py-3 px-4 font-semibold">Refund Status</th>
                            <th className="py-3 px-4 font-semibold text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFE9DF]">
                          {paymentsList.length === 0 ? (
                            <tr>
                              <td colSpan={9} className="py-10 text-center text-[#888073]">
                                <div className="space-y-1">
                                  <CreditCard className="w-8 h-8 text-[#D5CBB9] mx-auto" />
                                  <p className="font-semibold text-xs text-[#524E47]">No payment records found</p>
                                  <p className="text-[11px] text-[#888073]">
                                    Transactions processed through Razorpay or Cash on Delivery will appear here.
                                  </p>
                                </div>
                              </td>
                            </tr>
                          ) : (
                            paymentsList.map((p) => {
                              const isCaptured = p.status === 'captured';
                              const isRefunded = p.status === 'refunded' || p.refundStatus === 'full';
                              const refundableBalance = Math.max(0, p.amount - (p.refundedAmount || 0));

                              return (
                                <tr key={p.id} className="hover:bg-[#FAF8F5] transition-colors">
                                  {/* Payment ID */}
                                  <td className="py-3 px-4 font-mono font-semibold text-[#181818]">
                                    <button
                                      type="button"
                                      onClick={() => openPaymentDetailModal(p.id)}
                                      className="text-left hover:underline text-[#181818] cursor-pointer flex items-center gap-1"
                                      title="View payment record details"
                                    >
                                      {p.id}
                                    </button>
                                  </td>

                                  {/* Order ID */}
                                  <td className="py-3 px-4 font-mono font-bold text-[#181818]">
                                    {p.orderId}
                                  </td>

                                  {/* Customer */}
                                  <td className="py-3 px-4">
                                    <span className="block font-semibold text-[#181818]">{p.customerName}</span>
                                    <span className="text-[10px] text-[#888073]">{p.customerEmail}</span>
                                  </td>

                                  {/* Method */}
                                  <td className="py-3 px-4">
                                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-[#F0ECE1] text-[#524E47]">
                                      {p.paymentMethod}
                                    </span>
                                  </td>

                                  {/* Amount */}
                                  <td className="py-3 px-4 font-bold tabular-nums text-[#181818]">
                                    ₹{p.amount.toLocaleString('en-IN')}
                                  </td>

                                  {/* Status */}
                                  <td className="py-3 px-4">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                        p.status === 'captured'
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : p.status === 'refunded'
                                          ? 'bg-purple-100 text-purple-800'
                                          : p.status === 'failed'
                                          ? 'bg-rose-100 text-rose-800'
                                          : 'bg-amber-100 text-amber-800'
                                      }`}
                                    >
                                      {p.status === 'captured' ? 'Captured / Settled' : p.status.toUpperCase()}
                                    </span>
                                  </td>

                                  {/* Date */}
                                  <td className="py-3 px-4 text-[#888073]">
                                    {new Date(p.transactionDate).toLocaleDateString('en-GB', {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                    })}
                                  </td>

                                  {/* Refund Status */}
                                  <td className="py-3 px-4">
                                    {p.refundStatus === 'full' ? (
                                      <span className="text-[10px] font-semibold text-purple-800 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                                        Fully Refunded (₹{p.refundedAmount.toLocaleString('en-IN')})
                                      </span>
                                    ) : p.refundStatus === 'partial' ? (
                                      <span className="text-[10px] font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                                        Partial (₹{p.refundedAmount.toLocaleString('en-IN')})
                                      </span>
                                    ) : (
                                      <span className="text-[10px] text-[#888073]">None</span>
                                    )}
                                  </td>

                                  {/* Actions */}
                                  <td className="py-3 px-4 text-right">
                                    <div className="flex items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => openPaymentDetailModal(p.id)}
                                        className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-[#D5CBB9] text-[#181818] rounded hover:bg-[#FAF8F5] cursor-pointer"
                                      >
                                        Details
                                      </button>

                                      {isCaptured && !isRefunded && refundableBalance > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => openRefundModal(p)}
                                          className="px-2.5 py-1 text-[11px] font-semibold bg-rose-50 border border-rose-200 text-rose-700 rounded hover:bg-rose-100 cursor-pointer"
                                        >
                                          Refund
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 8: CUSTOMER DIRECTORY */}
          {/* ========================================================================= */}
          {adminTab === 'customers' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="flex justify-between items-center pb-4 border-b border-[#E8E2D6]">
                <div>
                  <h2 className="text-2xl font-editorial font-bold text-[#181818]">
                    Clientele & Customer Intelligence ({customers.length})
                  </h2>
                  <p className="text-xs text-[#666056] mt-0.5">
                    Aggregated customer profiles, lifetime spend (LTV), and newsletter subscription status.
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-[#E8E2D6] shadow-xs overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#FAF8F5] text-[#524E47] uppercase tracking-wider border-b border-[#E8E2D6]">
                    <tr>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Contact</th>
                      <th className="py-3 px-4">Location</th>
                      <th className="py-3 px-4">Total Orders</th>
                      <th className="py-3 px-4">Lifetime Spend (LTV)</th>
                      <th className="py-3 px-4">Newsletter</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE9DF]">
                    {customers.map((c) => (
                      <tr key={c.email} className="hover:bg-[#FAF8F5]">
                        <td className="py-3 px-4 font-semibold text-[#181818]">{c.name}</td>
                        <td className="py-3 px-4">
                          <span className="block text-[#181818]">{c.email}</span>
                          <span className="text-[10px] text-[#888073]">{c.phone}</span>
                        </td>
                        <td className="py-3 px-4 text-[#524E47]">{c.city}, {c.state}</td>
                        <td className="py-3 px-4 font-bold font-mono">{c.totalOrders}</td>
                        <td className="py-3 px-4 font-bold font-mono text-[#181818]">
                          ₹{c.totalSpent.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4">
                          {c.isSubscriber ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              Subscribed
                            </span>
                          ) : (
                            <span className="text-[10px] text-[#888073]">Guest</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 9: COUPONS & PROMOTIONS */}
          {/* ========================================================================= */}
          {adminTab === 'coupons' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="flex justify-between items-center pb-4 border-b border-[#E8E2D6]">
                <div>
                  <h2 className="text-2xl font-editorial font-bold text-[#181818]">
                    Promotional Coupons & Voucher Campaigns
                  </h2>
                  <p className="text-xs text-[#666056] mt-0.5">
                    Configure percentage or flat Rupee discounts, minimum basket values, and expiration rules.
                  </p>
                </div>
                <button
                  onClick={openCreateCouponModal}
                  className="px-4 py-2 bg-[#181818] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Coupon</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {coupons.map((c) => {
                  const status = getCouponStatus(c, couponNowMs);
                  const badgeClass =
                    status === 'Active'
                      ? 'bg-emerald-100 text-emerald-800'
                      : status === 'Scheduled'
                        ? 'bg-amber-100 text-amber-800'
                        : status === 'Expired'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-stone-200 text-stone-700';

                  return (
                    <div
                      key={c.code}
                      className="bg-white p-5 rounded-xl border border-[#E8E2D6] flex flex-col justify-between space-y-4 shadow-xs"
                    >
                      <div>
                        <div className="flex justify-between items-center gap-2 mb-1">
                          <span className="font-mono text-sm font-bold text-[#181818] bg-[#FAF8F5] px-3 py-1 rounded border border-[#E8E2D6]">
                            {c.code}
                          </span>
                          <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold ${badgeClass}`}>
                            {status}
                          </span>
                        </div>
                        <p className="text-xs text-[#524E47] mt-3">{c.description}</p>
                        <div className="mt-3 space-y-1.5 text-[11px] text-[#666056] bg-[#FAF8F5] border border-[#F0ECE1] rounded-lg p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#736E66]">Discount:</span>
                            <span className="font-semibold text-[#181818] text-right">
                              {c.discountType === 'percentage'
                                ? `${c.discountValue}% off`
                                : `₹${Number(c.discountValue).toLocaleString('en-IN')} off`}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#736E66]">Start:</span>
                            <span className="font-medium text-[#181818] text-right">
                              {formatISTDateTime(c.startDate)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#736E66]">Expiry:</span>
                            <span className="font-medium text-[#181818] text-right">
                              {formatISTDateTime(c.expiryDate)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-[#F0ECE1] flex justify-between items-center gap-2 text-[11px] text-[#736E66]">
                        <span>Min Order: <strong>₹{c.minOrderValue.toLocaleString('en-IN')}</strong></span>
                        <div className="flex items-center gap-3">
                          <button
                            onClick={() => handleToggleCouponStatus(c)}
                            disabled={couponTogglingCode === c.code}
                            className="text-[#3D4E41] hover:underline font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {couponTogglingCode === c.code ? '...' : c.active ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            onClick={() => handleDeleteCoupon(c.code)}
                            className="text-rose-600 hover:underline font-semibold cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 10: CUSTOMER INQUIRIES */}
          {/* ========================================================================= */}
          {adminTab === 'inquiries' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="flex justify-between items-center pb-4 border-b border-[#E8E2D6]">
                <div>
                  <h2 className="text-2xl font-editorial font-bold text-[#181818]">
                    Client Support & Styling Concierge Inquiries
                  </h2>
                  <p className="text-xs text-[#666056] mt-0.5">
                    Messages received through the Contact Support and Bespoke Inquiries form.
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-[#E8E2D6] shadow-xs divide-y divide-[#EFE9DF]">
                {inquiries.length > 0 ? (
                  inquiries.map((inq) => (
                    <div key={inq.id} className="p-5 space-y-3 text-xs">
                      <div className="flex justify-between items-start">
                        <div>
                          <h4 className="font-semibold text-sm text-[#181818]">{inq.subject}</h4>
                          <p className="text-[#666056] mt-0.5">
                            From: <strong>{inq.name}</strong> ({inq.email}) {inq.phone && `· ${inq.phone}`}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-[#888073]">
                            {new Date(inq.createdAt).toLocaleDateString('en-GB')}
                          </span>
                          <button
                            onClick={() => handleUpdateInquiryStatus(inq.id, inq.status)}
                            className={`px-2.5 py-1 rounded text-[10px] font-bold ${
                              inq.status === 'resolved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {inq.status === 'resolved' ? 'Resolved ✓' : 'Mark Resolved'}
                          </button>
                        </div>
                      </div>
                      <p className="p-3.5 bg-[#FAF8F5] rounded-lg border border-[#E8E2D6] text-[#2C2B29] leading-relaxed">
                        {inq.message}
                      </p>
                    </div>
                  ))
                ) : (
                  <div className="py-16 text-center text-xs text-[#736E66]">
                    No client support inquiries currently pending.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 11: REPORTS & ANALYTICS */}
          {/* ========================================================================= */}
          {adminTab === 'analytics' && stats && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="flex justify-between items-center pb-4 border-b border-[#E8E2D6]">
                <div>
                  <h2 className="text-2xl font-editorial font-bold text-[#181818]">
                    Atelier Commercial Analytics & Trends
                  </h2>
                  <p className="text-xs text-[#666056] mt-0.5">
                    Verified sales performance, top garment velocities, and regional metrics.
                  </p>
                </div>
              </div>

              {/* 3 Metric Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white p-5 rounded-xl border border-[#E8E2D6] shadow-xs">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#736E66]">
                    Total Registered Clients
                  </span>
                  <p className="text-2xl font-bold font-mono text-[#181818] mt-1">{stats.totalCustomers || 0}</p>
                  <p className="text-[11px] text-[#888073] mt-1">Clients who have purchased</p>
                </div>

                <div className="bg-white p-5 rounded-xl border border-[#E8E2D6] shadow-xs">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#736E66]">
                    Newsletter Members
                  </span>
                  <p className="text-2xl font-bold font-mono text-[#181818] mt-1">{stats.totalSubscribers || 0}</p>
                  <p className="text-[11px] text-[#888073] mt-1">Exclusive style release subscribers</p>
                </div>

                <div className="bg-white p-5 rounded-xl border border-[#E8E2D6] shadow-xs">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#736E66]">
                    Fulfillment Rate
                  </span>
                  <p className="text-2xl font-bold font-mono text-[#181818] mt-1">
                    {stats.totalOrders > 0
                      ? `${Math.round(((stats.paidOrdersCount || 0) / stats.totalOrders) * 100)}%`
                      : '100%'}
                  </p>
                  <p className="text-[11px] text-[#888073] mt-1">Paid vs pending conversion ratio</p>
                </div>
              </div>

              {/* Top Selling Products */}
              {stats.topSelling && stats.topSelling.length > 0 && (
                <div className="bg-white rounded-xl border border-[#E8E2D6] shadow-xs p-6 space-y-4">
                  <h3 className="font-editorial text-lg font-bold text-[#181818]">
                    Best-Selling Garments by Volume
                  </h3>
                  <div className="space-y-3">
                    {stats.topSelling.map((ts, idx) => (
                      <div key={ts.product.id} className="flex items-center justify-between p-3 bg-[#FAF8F5] rounded-lg border border-[#E8E2D6]">
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-bold text-xs text-[#888073]">#{idx + 1}</span>
                          <div>
                            <p className="font-semibold text-xs text-[#181818]">{ts.product.name}</p>
                            <span className="text-[10px] text-[#736E66]">{ts.product.category}</span>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="font-bold text-xs font-mono text-[#181818] block">{ts.unitsSold} units</span>
                          <span className="text-[10px] font-mono text-emerald-800">₹{ts.revenue.toLocaleString('en-IN')}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB: SALE ADVERTISEMENT MANAGER (DB-BACKED)                               */}
          {/* ========================================================================= */}
          {adminTab === 'sale_ads' && adminToken && (
            <SaleAdManagerTab
              adminToken={adminToken}
              products={products}
              onRefreshStorefront={refreshSaleAds}
              onToast={showToast}
            />
          )}

          {/* ========================================================================= */}
          {/* TAB 12: STORE SETTINGS */}
          {/* ========================================================================= */}
          {adminTab === 'settings' && (
            <div className="space-y-6 animate-in fade-in duration-150 max-w-5xl">
              <div className="flex justify-between items-center pb-4 border-b border-[#E8E2D6]">
                <div>
                  <h2 className="text-2xl font-editorial font-bold text-[#181818]">
                    Store Settings · Business Details &amp; Security
                  </h2>
                  <p className="text-xs text-[#666056] mt-0.5">
                    Configure registered/return addresses, GSTIN, invoice numbering, logo &amp; signature, Razorpay, and access.
                  </p>
                </div>
              </div>

              <BusinessDetailsCard
                adminToken={adminToken}
                initialSettings={businessSettings}
                onSaved={(saved) => setBusinessSettings(saved)}
                onToast={showToast}
              />

              <div className="bg-white p-6 rounded-xl border border-[#E8E2D6] shadow-xs space-y-6 text-xs">
                <div className="space-y-2">
                  <h4 className="font-bold uppercase tracking-wider text-[#3D4E41]">Brand & Atelier Identity</h4>
                  <p className="text-[#666056]">Brand: <strong>StitchwellLane Apparel Private Limited</strong></p>
                  <p className="text-[#666056]">Primary Flagship: {BRAND_CONFIG.seller.addressLine1}, {BRAND_CONFIG.seller.addressLine2}</p>
                  <p className="text-[#666056]">Support Desk: care@stitchwelllane.com · +91 (022) 4892-9100</p>
                </div>

                <div className="pt-4 border-t border-[#F0ECE1] space-y-2">
                  <h4 className="font-bold uppercase tracking-wider text-[#3D4E41]">Currency & Taxes</h4>
                  <p className="text-[#666056]">Currency: <strong>Indian Rupee (INR ₹)</strong></p>
                  <p className="text-[#666056]">GST Standard: Added at checkout (5% up to ₹2,500, 18% above per piece)</p>
                  <p className="text-[#666056]">Shipping: Free on orders ₹1,999+ · Standard Express courier delivery</p>
                </div>

                <div className="pt-4 border-t border-[#F0ECE1] space-y-2">
                  <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
                    <div>
                      <h4 className="font-bold uppercase tracking-wider text-[#3D4E41]">Razorpay Payment Gateway</h4>
                      <p className="text-[#666056] mt-0.5">Test/Live credentials, Key ID, Key Secret, and Webhook listener.</p>
                    </div>
                    <button
                      onClick={() => {
                        setPaymentSubTab('settings');
                        fetchRazorpayConfig();
                        setAdminTab('payments');
                      }}
                      className="px-3.5 py-2 bg-[#181818] text-white font-semibold rounded-lg hover:bg-[#2C2C2C] flex items-center gap-1.5 cursor-pointer self-start sm:self-auto shadow-xs"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      Configure Razorpay Settings
                    </button>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#F0ECE1] space-y-2">
                  <h4 className="font-bold uppercase tracking-wider text-[#3D4E41]">Security & Administrator PIN</h4>
                  <p className="text-[#666056]">Active Session: Valid for 24 hours via server HMAC-SHA256 bearer token</p>
                  <p className="text-[#666056]">Environment Variable: Configure <code>ADMIN_SECRET_KEY</code> in production <code>.env</code></p>
                  <div className="pt-2">
                    <button
                      onClick={handleLogout}
                      className="px-4 py-2 bg-rose-50 text-rose-700 font-semibold rounded border border-rose-200 hover:bg-rose-100"
                    >
                      Lock Admin Console Now
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ========================================================================= */}
      {/* MODAL: Quick Stock Adjustment */}
      {/* ========================================================================= */}
      {quickStockProduct && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-[#FAF8F5] border border-[#E8E2D6] w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-[#E8E2D6]">
              <div>
                <h3 className="font-editorial text-lg font-bold text-[#181818]">Quick Stock Adjustment</h3>
                <p className="text-xs text-[#736E66]">{quickStockProduct.name}</p>
              </div>
              <button onClick={() => setQuickStockProduct(null)} className="text-[#181818] p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveQuickStock} className="space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-2">
                {quickStockProduct.sizes.map((s) => (
                  <div key={s.size} className="p-2.5 bg-white border border-[#D5CBB9] rounded-lg text-center">
                    <label className="block text-[11px] font-bold text-[#181818] mb-1">Size {s.size}</label>
                    <input
                      type="number"
                      min={0}
                      value={quickStockValues[s.size] !== undefined ? quickStockValues[s.size] : s.stock}
                      onChange={(e) =>
                        setQuickStockValues({
                          ...quickStockValues,
                          [s.size]: Math.max(0, parseInt(e.target.value, 10) || 0),
                        })
                      }
                      className="w-full text-center py-1 border border-[#D5CBB9] rounded font-mono font-bold"
                    />
                  </div>
                ))}
              </div>

              <button
                type="submit"
                className="w-full py-3 bg-[#181818] text-white text-xs font-semibold rounded-lg uppercase tracking-wider hover:bg-[#2C2C2C] cursor-pointer"
              >
                Apply Inventory Changes
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: Order Fulfillment & Courier Assignment */}
      {/* ========================================================================= */}
      {editingOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-[#FAF8F5] border border-[#E8E2D6] w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-[#E8E2D6]">
              <div>
                <h3 className="font-editorial text-lg font-bold text-[#181818]">Fulfillment & Logistics</h3>
                <p className="text-xs font-mono text-[#736E66]">{editingOrder.id} · {editingOrder.customer.name}</p>
              </div>
              <button onClick={() => setEditingOrder(null)} className="text-[#181818] p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveOrderStatus} className="space-y-4 text-xs">
              <div>
                <label className="block mb-1 text-[#524E47] font-semibold">Logistics Status</label>
                <select
                  value={orderStatusVal}
                  onChange={(e) => setOrderStatusVal(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-[#D5CBB9] rounded-lg bg-white"
                >
                  <option value="Placed">Placed</option>
                  <option value="Confirmed">Confirmed</option>
                  <option value="Processing">Processing / Tailoring</option>
                  <option value="Shipped">Shipped</option>
                  <option value="Out for Delivery">Out for Delivery</option>
                  <option value="Delivered">Delivered</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>

              <div>
                <label className="block mb-1 text-[#524E47] font-semibold">Courier Logistics Partner</label>
                <select
                  value={courierNameVal}
                  onChange={(e) => setCourierNameVal(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-[#D5CBB9] rounded-lg bg-white"
                >
                  <option value="Delhivery Express">Delhivery Express</option>
                  <option value="Blue Dart Express">Blue Dart Express</option>
                  <option value="Bluedart Air">Bluedart Air</option>
                  <option value="Shadowfax Logistics">Shadowfax Logistics</option>
                  <option value="DTDC India">DTDC India</option>
                </select>
              </div>

              <div>
                <label className="block mb-1 text-[#524E47] font-semibold">Air Waybill (AWB) / Tracking Number</label>
                <input
                  type="text"
                  value={trackingNumberVal}
                  onChange={(e) => setTrackingNumberVal(e.target.value)}
                  placeholder="e.g. DL982142IN or BD732910"
                  className="w-full px-3.5 py-2.5 border border-[#D5CBB9] rounded-lg bg-white font-mono uppercase"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block mb-1 text-[#524E47] font-semibold">Service Type</label>
                  <select
                    value={orderServiceTypeVal}
                    onChange={(e) => setOrderServiceTypeVal(e.target.value === 'Express' ? 'Express' : 'Normal')}
                    className="w-full px-3.5 py-2.5 border border-[#D5CBB9] rounded-lg bg-white"
                  >
                    <option value="Normal">Normal</option>
                    <option value="Express">Express</option>
                  </select>
                </div>
                <div>
                  <label className="block mb-1 text-[#524E47] font-semibold">Weight (grams, optional)</label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={packageWeightVal}
                    onChange={(e) => setPackageWeightVal(e.target.value)}
                    placeholder="e.g. 450"
                    className="w-full px-3.5 py-2.5 border border-[#D5CBB9] rounded-lg bg-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block mb-1 text-[#524E47] font-semibold">
                  Payment Status ({editingOrder.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Online Prepaid'})
                </label>
                <select
                  value={paymentStatusVal}
                  onChange={(e) => setPaymentStatusVal(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-[#D5CBB9] rounded-lg bg-white font-medium"
                >
                  <option value="pending">Pending (Outstanding Amount: ₹{editingOrder.total.toLocaleString('en-IN')})</option>
                  <option value="paid">Paid & Settled</option>
                  <option value="failed">Failed</option>
                  <option value="refunded">Refunded</option>
                </select>
                {editingOrder.paymentMethod === 'cod' && (
                  <p className="text-[11px] text-amber-800 font-medium mt-1">
                    Mark as &quot;Paid&quot; once courier associate confirms collection of ₹{editingOrder.total.toLocaleString('en-IN')} at delivery.
                  </p>
                )}
              </div>

              <button
                type="submit"
                className="w-full py-3 bg-[#181818] text-white text-xs font-semibold rounded-lg uppercase tracking-wider hover:bg-[#2C2C2C] cursor-pointer"
              >
                Save Dispatch & Update Customer
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: Create Promotional Coupon */}
      {/* ========================================================================= */}
      {showAddCoupon && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-[#FAF8F5] border border-[#E8E2D6] w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-[#E8E2D6]">
              <h3 className="font-editorial text-lg font-bold text-[#181818]">Create Promotional Coupon</h3>
              <button
                type="button"
                onClick={() => {
                  setShowAddCoupon(false);
                  setCouponFormError('');
                }}
                className="text-[#181818] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCoupon} className="space-y-3 text-xs">
              {couponFormError && (
                <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 font-medium">
                  {couponFormError}
                </div>
              )}

              <div>
                <label className="block mb-1 text-[#524E47] font-semibold">Coupon Code *</label>
                <input
                  type="text"
                  required
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder="e.g. DIWALI20 or ATELIER10"
                  className="w-full px-3.5 py-2 border border-[#D5CBB9] rounded-lg bg-white font-mono uppercase"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block mb-1 text-[#524E47] font-semibold">Discount Type</label>
                  <select
                    value={couponType}
                    onChange={(e) => setCouponType(e.target.value as any)}
                    className="w-full px-3.5 py-2 border border-[#D5CBB9] rounded-lg bg-white"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed Rupee (₹)</option>
                  </select>
                </div>
                <div>
                  <label className="block mb-1 text-[#524E47] font-semibold">Discount Value *</label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    max={couponType === 'percentage' ? '100' : undefined}
                    value={couponVal}
                    onChange={(e) => setCouponVal(e.target.value)}
                    placeholder="15"
                    className="w-full px-3.5 py-2 border border-[#D5CBB9] rounded-lg bg-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block mb-1 text-[#524E47] font-semibold">Minimum Order Value (₹)</label>
                <input
                  type="number"
                  required
                  min="0"
                  step="any"
                  value={couponMinOrder}
                  onChange={(e) => setCouponMinOrder(e.target.value)}
                  placeholder="2499"
                  className="w-full px-3.5 py-2 border border-[#D5CBB9] rounded-lg bg-white font-mono"
                />
              </div>

              <div>
                <label htmlFor="coupon-start-datetime" className="block mb-1 text-[#524E47] font-semibold">
                  Start Date &amp; Time (IST) *
                </label>
                <input
                  id="coupon-start-datetime"
                  type="datetime-local"
                  required
                  value={couponStartDate}
                  onChange={(e) => {
                    setCouponStartDate(e.target.value);
                    setCouponFormError('');
                  }}
                  className="w-full min-h-[42px] sm:min-h-[38px] px-3.5 py-2 border border-[#D5CBB9] rounded-lg bg-white font-mono text-sm sm:text-xs [color-scheme:light]"
                />
              </div>

              <div>
                <label htmlFor="coupon-expiry-datetime" className="block mb-1 text-[#524E47] font-semibold">
                  Expiry Date &amp; Time (IST) *
                </label>
                <input
                  id="coupon-expiry-datetime"
                  type="datetime-local"
                  required
                  min={couponStartDate || undefined}
                  value={couponExpiryDate}
                  onChange={(e) => {
                    setCouponExpiryDate(e.target.value);
                    setCouponFormError('');
                  }}
                  className="w-full min-h-[42px] sm:min-h-[38px] px-3.5 py-2 border border-[#D5CBB9] rounded-lg bg-white font-mono text-sm sm:text-xs [color-scheme:light]"
                />
                <p className="mt-1 text-[10px] text-[#736E66]">
                  All times use Indian Standard Time (Asia/Kolkata). Status updates automatically.
                </p>
              </div>

              <div>
                <label className="block mb-1 text-[#524E47] font-semibold">Description</label>
                <input
                  type="text"
                  value={couponDesc}
                  onChange={(e) => setCouponDesc(e.target.value)}
                  placeholder="e.g. 15% privilege discount on orders above ₹2,499"
                  className="w-full px-3.5 py-2 border border-[#D5CBB9] rounded-lg bg-white"
                />
              </div>

              <button
                type="submit"
                disabled={couponSaving}
                className="w-full py-3 bg-[#181818] text-white text-xs font-semibold rounded-lg uppercase tracking-wider hover:bg-[#2C2C2C] cursor-pointer mt-2 disabled:opacity-60"
              >
                {couponSaving ? 'Saving...' : 'Activate Coupon'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: Payment Details Audit Modal */}
      {/* ========================================================================= */}
      {selectedPaymentDetail && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-[#FAF8F5] border border-[#E8E2D6] w-full max-w-2xl rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-[#E8E2D6]">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#736E66] block">Payment Gateway Transaction Record</span>
                <h3 className="font-editorial text-xl font-bold text-[#181818] font-mono mt-0.5">
                  {selectedPaymentDetail.payment.id}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPaymentDetail(null)}
                className="text-[#736E66] hover:text-[#181818] p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {/* Status Header Strip */}
              <div className="p-4 rounded-xl bg-white border border-[#E8E2D6] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] text-[#736E66] block">Payment Status</span>
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded text-xs font-bold mt-1 ${
                      selectedPaymentDetail.payment.status === 'captured'
                        ? 'bg-emerald-100 text-emerald-800'
                        : selectedPaymentDetail.payment.status === 'refunded'
                        ? 'bg-purple-100 text-purple-800'
                        : selectedPaymentDetail.payment.status === 'failed'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {selectedPaymentDetail.payment.status.toUpperCase()}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-[#736E66] block">Amount Settled</span>
                  <span className="text-base font-editorial font-bold text-[#181818] block mt-0.5">
                    ₹{selectedPaymentDetail.payment.amount.toLocaleString('en-IN')}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-[#736E66] block">Cryptographic Signature</span>
                  <span className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1 mt-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {selectedPaymentDetail.payment.signatureVerified ? 'HMAC-SHA256 Verified' : 'Unsigned / COD'}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-[#736E66] block">Payment Rail</span>
                  <span className="text-[11px] font-mono font-semibold uppercase text-[#181818] block mt-1">
                    {selectedPaymentDetail.payment.paymentMethod}
                  </span>
                </div>
              </div>

              {/* Order & Customer Details */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white p-4 rounded-xl border border-[#E8E2D6] space-y-2">
                  <h4 className="font-semibold text-[#181818] border-b border-[#F0ECE1] pb-1.5">
                    Customer Information
                  </h4>
                  <div className="space-y-1 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-[#736E66]">Name:</span>
                      <span className="font-semibold text-[#181818]">{selectedPaymentDetail.payment.customerName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#736E66]">Email:</span>
                      <span className="font-semibold text-[#181818]">{selectedPaymentDetail.payment.customerEmail}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#736E66]">Phone:</span>
                      <span className="font-semibold text-[#181818]">{selectedPaymentDetail.payment.customerPhone}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-[#E8E2D6] space-y-2">
                  <h4 className="font-semibold text-[#181818] border-b border-[#F0ECE1] pb-1.5">
                    Linked Order Metadata
                  </h4>
                  <div className="space-y-1 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-[#736E66]">Order ID:</span>
                      <span className="font-mono font-bold text-[#181818]">{selectedPaymentDetail.payment.orderId}</span>
                    </div>
                    {selectedPaymentDetail.payment.razorpayOrderId && (
                      <div className="flex justify-between">
                        <span className="text-[#736E66]">Razorpay Order:</span>
                        <span className="font-mono text-[#181818]">{selectedPaymentDetail.payment.razorpayOrderId}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-[#736E66]">Transaction Date:</span>
                      <span className="text-[#181818]">{new Date(selectedPaymentDetail.payment.transactionDate).toLocaleString('en-GB')}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Refund History */}
              {selectedPaymentDetail.payment.refunds && selectedPaymentDetail.payment.refunds.length > 0 && (
                <div className="bg-white p-4 rounded-xl border border-[#E8E2D6] space-y-2">
                  <h4 className="font-semibold text-[#181818] border-b border-[#F0ECE1] pb-1.5">
                    Refund History ({selectedPaymentDetail.payment.refunds.length})
                  </h4>
                  <div className="space-y-2">
                    {selectedPaymentDetail.payment.refunds.map((rf) => (
                      <div key={rf.id} className="p-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8E2D6] flex justify-between items-center text-[11px]">
                        <div>
                          <span className="font-mono font-semibold text-[#181818] block">{rf.id}</span>
                          <span className="text-[#736E66]">{rf.reason}</span>
                        </div>
                        <div className="text-right">
                          <span className="font-bold text-rose-700 block">₹{rf.amount.toLocaleString('en-IN')}</span>
                          <span className="text-[10px] text-[#888073]">{new Date(rf.createdAt).toLocaleDateString('en-GB')}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Linked Order Items */}
              {selectedPaymentDetail.order?.items && (
                <div className="bg-white p-4 rounded-xl border border-[#E8E2D6] space-y-2">
                  <h4 className="font-semibold text-[#181818] border-b border-[#F0ECE1] pb-1.5">
                    Purchased Atelier Garments
                  </h4>
                  <div className="space-y-2">
                    {selectedPaymentDetail.order.items.map((it, idx) => (
                      <div key={idx} className="flex items-center justify-between text-[11px] py-1">
                        <div className="flex items-center gap-2">
                          <img
                            src={it.product.images[0] || '/images/products/pd1177/pd1177-main.jpg'}
                            alt={it.product.name}
                            className="w-8 h-8 rounded object-cover border border-[#E8E2D6]"
                          />
                          <div>
                            <span className="font-semibold text-[#181818] block">{it.product.name}</span>
                            <span className="text-[10px] text-[#736E66]">Size: {it.size} · Color: {it.color} · Qty: {it.quantity}</span>
                          </div>
                        </div>
                        <span className="font-bold tabular-nums text-[#181818]">
                          ₹{(it.unitPrice * it.quantity).toLocaleString('en-IN')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Modal Footer */}
              <div className="flex justify-between items-center pt-2 border-t border-[#E8E2D6]">
                <button
                  type="button"
                  onClick={() => setSelectedPaymentDetail(null)}
                  className="px-4 py-2 border border-[#D5CBB9] rounded-lg text-xs font-semibold text-[#524E47] hover:bg-white cursor-pointer"
                >
                  Close
                </button>

                {selectedPaymentDetail.payment.status === 'captured' &&
                  (selectedPaymentDetail.payment.refundedAmount || 0) < selectedPaymentDetail.payment.amount && (
                    <button
                      type="button"
                      onClick={() => {
                        const p = selectedPaymentDetail.payment;
                        setSelectedPaymentDetail(null);
                        openRefundModal(p);
                      }}
                      className="px-4 py-2 bg-rose-700 text-white rounded-lg text-xs font-semibold uppercase tracking-wider hover:bg-rose-800 cursor-pointer"
                    >
                      Issue Refund
                    </button>
                  )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: Process Refund Modal */}
      {/* ========================================================================= */}
      {refundModalPayment && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-[#FAF8F5] border border-[#E8E2D6] w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-[#E8E2D6]">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-700 block">Financial Refund Action</span>
                <h3 className="font-editorial text-lg font-bold text-[#181818]">Issue Payment Refund</h3>
              </div>
              <button
                type="button"
                onClick={() => setRefundModalPayment(null)}
                className="text-[#736E66] hover:text-[#181818] p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmRefund} className="space-y-3.5 text-xs">
              <div className="p-3 bg-white rounded-lg border border-[#E8E2D6] space-y-1.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#736E66]">Order ID:</span>
                  <span className="font-mono font-bold text-[#181818]">{refundModalPayment.orderId}</span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#736E66]">Customer:</span>
                  <span className="font-semibold text-[#181818]">{refundModalPayment.customerName}</span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#736E66]">Total Charged:</span>
                  <span className="font-bold text-[#181818]">₹{refundModalPayment.amount.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#736E66]">Max Refundable Balance:</span>
                  <span className="font-bold text-emerald-800">
                    ₹{(refundModalPayment.amount - (refundModalPayment.refundedAmount || 0)).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div>
                <label className="block mb-1 font-semibold text-[#181818]">
                  Refund Amount (INR ₹) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={refundModalPayment.amount - (refundModalPayment.refundedAmount || 0)}
                  value={refundAmountInput}
                  onChange={(e) => setRefundAmountInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-[#D5CBB9] rounded-lg bg-white font-mono text-sm font-bold text-[#181818] focus:outline-none focus:border-[#181818]"
                />
                <p className="text-[10px] text-[#736E66] mt-1">
                  You can issue a partial or full refund up to the remaining settlement balance.
                </p>
              </div>

              <div>
                <label className="block mb-1 font-semibold text-[#181818]">
                  Reason for Refund *
                </label>
                <select
                  value={refundReasonInput}
                  onChange={(e) => setRefundReasonInput(e.target.value)}
                  className="w-full px-3 py-2 border border-[#D5CBB9] rounded-lg bg-white mb-2"
                >
                  <option value="Customer Return / Sizing Exchange">Customer Return / Sizing Exchange</option>
                  <option value="Order Cancellation by Customer">Order Cancellation by Customer</option>
                  <option value="Defective Garment / Fabric Inspection">Defective Garment / Fabric Inspection</option>
                  <option value="Courier Delivery Failure / RTO">Courier Delivery Failure / RTO</option>
                  <option value="Administrative Settlement Adjustment">Administrative Settlement Adjustment</option>
                </select>
                <input
                  type="text"
                  value={refundReasonInput}
                  onChange={(e) => setRefundReasonInput(e.target.value)}
                  placeholder="Or enter custom reason"
                  className="w-full px-3 py-2 border border-[#D5CBB9] rounded-lg bg-white"
                />
              </div>

              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-[11px] text-rose-900 leading-relaxed">
                <span className="font-bold block mb-0.5">Audit Trail Notice:</span>
                This action is irreversible. The customer order status and tracking timeline will be updated immediately upon confirmation.
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRefundModalPayment(null)}
                  className="w-1/2 py-2.5 bg-white border border-[#D5CBB9] text-[#524E47] rounded-lg text-xs font-semibold hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={refundProcessing}
                  className="w-1/2 py-2.5 bg-rose-700 text-white rounded-lg text-xs font-semibold uppercase tracking-wider hover:bg-rose-800 cursor-pointer shadow-xs"
                >
                  {refundProcessing ? 'Processing...' : 'Confirm Refund'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: View / Print Separate Tax Invoice (A4) & Courier Label (4×6) (Store Admin) */}
      {selectedAdminInvoiceOrder && (
        <InvoiceModal
          orderId={selectedAdminInvoiceOrder.id}
          order={orders.find((x) => x.id === selectedAdminInvoiceOrder.id) || selectedAdminInvoiceOrder}
          adminToken={adminToken || undefined}
          initialDoc={selectedAdminDocMode}
          onDownloadLabel={() =>
            handleAdminDownloadLabel(
              orders.find((x) => x.id === selectedAdminInvoiceOrder.id) || selectedAdminInvoiceOrder
            )
          }
          onDownloadBoth={() =>
            handleAdminDownloadBoth(
              orders.find((x) => x.id === selectedAdminInvoiceOrder.id) || selectedAdminInvoiceOrder
            )
          }
          onClose={() => setSelectedAdminInvoiceOrder(null)}
        />
      )}

      {/* MODAL: Record Stock In / Out / Adjustment / Return */}
      {movementModalProduct && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setMovementSaving(true);
              try {
                const res = await fetch('/api/admin/inventory/movement', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${adminToken}`,
                  },
                  body: JSON.stringify({
                    productId: movementModalProduct.id,
                    type: movementForm.type,
                    quantity: Number(movementForm.quantity),
                    size: movementForm.size || undefined,
                    reason: movementForm.reason || undefined,
                  }),
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'Failed to update stock');
                setMovementModalProduct(null);
                showToast(`Stock ledger updated (${movementForm.type.replace(/_/g, ' ')})`);
                await refreshProducts();
                await fetchAdminData();
              } catch (err: any) {
                showToast(err?.message || 'Stock update failed');
              } finally {
                setMovementSaving(false);
              }
            }}
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-[#E8E2D6] overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#FAF8F5] border-b border-[#E8E2D6] flex items-center justify-between">
              <div>
                <p className="text-[11px] font-mono font-bold text-[#7A3E36]">{movementModalProduct.sku}</p>
                <h3 className="text-sm font-semibold text-[#181818]">{movementModalProduct.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setMovementModalProduct(null)}
                className="p-1 rounded-full hover:bg-[#EFE7E0]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#524E47] mb-1">Movement Type</label>
                <select
                  value={movementForm.type}
                  onChange={(e) => setMovementForm({ ...movementForm, type: e.target.value as StockMovementType })}
                  className="w-full px-3 py-2 border border-[#D5CBB9] rounded-lg"
                >
                  <option value="stock_in">Stock In (+)</option>
                  <option value="stock_out">Stock Out (-)</option>
                  <option value="adjustment">Stock Adjustment (+/-)</option>
                  <option value="purchase_return">Purchase Return (-)</option>
                  <option value="supplier_return">Supplier Return (-)</option>
                  <option value="customer_return">Customer Return Restock (+)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#524E47] mb-1">Quantity</label>
                  <input
                    type="number"
                    required
                    value={movementForm.quantity}
                    onChange={(e) => setMovementForm({ ...movementForm, quantity: e.target.value })}
                    className="w-full px-3 py-2 border border-[#D5CBB9] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#524E47] mb-1">Size</label>
                  <select
                    value={movementForm.size}
                    onChange={(e) => setMovementForm({ ...movementForm, size: e.target.value })}
                    className="w-full px-3 py-2 border border-[#D5CBB9] rounded-lg"
                  >
                    <option value="">Auto / Primary Size</option>
                    {movementModalProduct.sizes.map((s) => (
                      <option key={s.size} value={s.size}>
                        {s.size} (cur: {s.stock})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-[#524E47] mb-1">Reason / Note</label>
                <input
                  value={movementForm.reason}
                  onChange={(e) => setMovementForm({ ...movementForm, reason: e.target.value })}
                  placeholder="e.g. Damaged piece returned to Surat supplier"
                  className="w-full px-3 py-2 border border-[#D5CBB9] rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-[#FAF8F5] border-t border-[#E8E2D6] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMovementModalProduct(null)}
                className="px-4 py-2 rounded-lg border border-[#D5CBB9] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={movementSaving}
                className="px-5 py-2 rounded-lg bg-[#181818] text-white text-xs font-semibold hover:bg-[#2C2C2C] disabled:opacity-50"
              >
                {movementSaving ? 'Recording...' : 'Record Movement'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Barcode & QR Label */}
      {barcodeModalProduct && (
        <BarcodeModal
          sku={barcodeModalProduct.sku}
          barcodeValue={barcodeModalProduct.barcode}
          productName={barcodeModalProduct.name}
          price={barcodeModalProduct.price}
          category={barcodeModalProduct.category}
          onClose={() => setBarcodeModalProduct(null)}
        />
      )}

      {/* MODAL: Confirm Archive / Delete Order */}
      {archiveTargetOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-[#E8E2D6] overflow-hidden">
            <div className="px-5 py-4 bg-[#FAF8F5] border-b border-[#E8E2D6] flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-700">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="text-base font-semibold text-[#181818]">Delete this order?</h3>
              </div>
              <button
                type="button"
                onClick={() => !archiveProcessing && setArchiveTargetOrder(null)}
                className="p-1.5 rounded-full hover:bg-[#EFE7E0] text-[#524E47]"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E8E2D6] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[#736E66]">Order ID</span>
                  <span className="font-mono font-bold text-[#181818]">{archiveTargetOrder.id}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#736E66]">Customer Name</span>
                  <span className="font-semibold text-[#181818]">{archiveTargetOrder.customer.name}</span>
                </div>
              </div>

              <p className="text-[#524E47] leading-relaxed">
                Are you sure you want to delete this order? This action will remove it from the active orders list.
              </p>
            </div>

            <div className="px-5 py-3.5 bg-[#FAF8F5] border-t border-[#E8E2D6] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={archiveProcessing}
                onClick={() => setArchiveTargetOrder(null)}
                className="px-4 py-2 rounded-lg border border-[#D5CBB9] bg-white text-xs font-semibold text-[#524E47] hover:bg-[#EFE7E0] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={archiveProcessing}
                onClick={handleConfirmArchiveOrder}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {archiveProcessing ? 'Deleting...' : 'Delete Order'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Confirm Permanent Delete (Archived Orders Only) */}
      {permanentDeleteOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-rose-200 overflow-hidden">
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-800">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="text-base font-semibold">Permanently delete archived order?</h3>
              </div>
              <button
                type="button"
                onClick={() => !permanentDeleteProcessing && setPermanentDeleteOrder(null)}
                className="p-1.5 rounded-full hover:bg-rose-100 text-rose-800"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E8E2D6] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[#736E66]">Order ID</span>
                  <span className="font-mono font-bold text-[#181818]">{permanentDeleteOrder.id}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#736E66]">Customer</span>
                  <span className="font-semibold text-[#181818]">{permanentDeleteOrder.customer.name}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#736E66]">Invoice / Total</span>
                  <span className="font-semibold text-[#181818]">
                    {permanentDeleteOrder.invoiceNumber || permanentDeleteOrder.id} · ₹{permanentDeleteOrder.total.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 leading-relaxed">
                <strong>Warning:</strong> This permanently removes the archived order and cannot be restored afterward. Financial, GST tax invoice summaries, and Razorpay payment audit records will be retained for compliance.
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#FAF8F5] border-t border-[#E8E2D6] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={permanentDeleteProcessing}
                onClick={() => setPermanentDeleteOrder(null)}
                className="px-4 py-2 rounded-lg border border-[#D5CBB9] bg-white text-xs font-semibold text-[#524E47] hover:bg-[#EFE7E0] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={permanentDeleteProcessing}
                onClick={handleConfirmPermanentDeleteOrder}
                className="px-4 py-2 rounded-lg bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800 disabled:opacity-50 cursor-pointer"
              >
                {permanentDeleteProcessing ? 'Removing...' : 'Permanently Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {detailOrder && (
        <OrderDetailModal
          order={orders.find((x) => x.id === detailOrder.id) || detailOrder}
          adminToken={adminToken}
          onClose={() => setDetailOrder(null)}
          onPrintLabel={(ord) => handleAdminDownloadLabel(ord)}
          onPrintInvoice={(ord) => handleAdminDownloadPdf(ord)}
          onPrintBoth={(ord) => handleAdminDownloadBoth(ord)}
          onViewDocument={(ord, doc) => {
            setSelectedAdminDocMode(doc);
            setSelectedAdminInvoiceOrder(ord);
          }}
          onUpdated={fetchAdminData}
          onToast={showToast}
        />
      )}
    </div>
  );
};
