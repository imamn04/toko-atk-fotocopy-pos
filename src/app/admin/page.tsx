"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import BarcodeGenerator from "@/components/BarcodeGenerator";
import {
  Package,
  Plus,
  AlertTriangle,
  Boxes,
  DollarSign,
  Printer,
  CheckCircle2,
  X,
  Search,
  ShoppingCart,
  TrendingUp,
  BarChart3,
  FileSpreadsheet,
  FileText,
  LogOut,
  User,
  Users,
  Edit,
  Trash2,
  PieChart as PieIcon,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  QrCode,
  Coins,
  ShieldCheck,
  Banknote,
  CreditCard,
  Camera,
  ScanBarcode,
  RotateCcw,
  Archive,
  FolderTree,
  Tags
} from "lucide-react";
import {
  ComposedChart,
  Area,
  Bar,
  BarChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  PieChart,
  Pie,
  Cell
} from "recharts";
import { exportTransactionsToExcel, TransactionReportData } from "@/lib/exportExcel";
import { exportTransactionsToPdf } from "@/lib/exportPdf";
import { printShiftZReport, ShiftReportData } from "@/lib/receiptPrinter";
import { Wallet, Settings, Sparkles } from "lucide-react";
import ExpenseManagerTab from "@/components/admin/ExpenseManagerTab";
import BundleManagerTab from "@/components/admin/BundleManagerTab";
import StoreSettingsTab from "@/components/admin/StoreSettingsTab";
import CameraBarcodeScanner from "@/components/CameraBarcodeScanner";
import { playBeepSound } from "@/lib/sound";

interface Category {
  id: string;
  name: string;
  _count?: {
    products: number;
  };
}

interface Product {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  costPrice: number;
  sellingPrice: number;
  stock: number;
  minStock: number;
  categoryId: string;
  category: {
    id: string;
    name: string;
  };
  unitMode?: "PCS_ONLY" | "PACK_ONLY" | "BOTH";
  hasPack?: boolean;
  packName?: string | null;
  packQuantity?: number | null;
  packPrice?: number | null;
  packBarcode?: string | null;
  isActive?: boolean;
}

interface UserAccount {
  id: string;
  name: string;
  username: string;
  role: "ADMIN" | "KARYAWAN";
  createdAt: string;
  _count?: {
    transactions: number;
  };
}

interface Stats {
  totalProducts: number;
  totalAssetValue: number;
  lowStockCount: number;
  archivedCount?: number;
}

interface ReportData {
  daily: {
    revenue: number;
    cost: number;
    profit: number;
    transactionCount: number;
    soldItems: { name: string; qty: number; subtotal: number }[];
  };
  rangeSummary: {
    revenue: number;
    cost: number;
    profit: number;
    transactionCount: number;
    aov: number;
    marginPercent: string;
  };
  bestSellers: { name: string; qty: number; totalSales: number }[];
  categoryBreakdown: { name: string; revenue: number; qty: number }[];
  paymentMethods: { method: string; total: number; count?: number }[];
  chartTrend: { date: string; omzet: number; laba: number; transaksi: number }[];
  transactions: {
    id: string;
    invoiceNumber: string;
    createdAt: string;
    cashPaid: number;
    totalAmount: number;
    totalCost: number;
    paymentMethod: string;
    status?: string;
    voidReason?: string | null;
    cashier: { name: string };
    items: {
      product?: { name: string } | null;
      bundle?: { name: string } | null;
      itemTitle?: string | null;
      qty: number;
      sellingPrice: number;
      subtotal: number;
    }[];
  }[];
}

interface UserSession {
  id: string;
  name: string;
  username: string;
  role: "ADMIN" | "KARYAWAN";
}

const PIE_COLORS = ["#2563eb", "#059669", "#d97706", "#7c3aed", "#e11d48", "#0891b2"];

/**
 * Smart Sliding Window Pagination Helper (Maksimal 7 tombol dengan Elipsis)
 * Menjaga layout pagination tetap rapi, stabil, dan bebas overflow berapapun jumlah halamannya.
 */
function getPaginationItems(currentPage: number, totalPages: number): (number | string)[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  // Jika di dekat halaman awal
  if (currentPage <= 4) {
    return [1, 2, 3, 4, 5, "...", totalPages];
  }

  // Jika di dekat halaman akhir
  if (currentPage >= totalPages - 3) {
    return [1, "...", totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
  }

  // Di tengah-tengah
  return [1, "...", currentPage - 1, currentPage, currentPage + 1, "...", totalPages];
}

export default function AdminPage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<UserSession | null>(null);

  // Tab Menu: 'inventory' | 'reports' | 'expenses' | 'bundles' | 'settings' | 'users' | 'shifts'
  const [activeTab, setActiveTab] = useState<
    "inventory" | "reports" | "expenses" | "bundles" | "settings" | "users" | "shifts"
  >("inventory");
  const [reportSubTab, setReportSubTab] = useState<"daily" | "monthly" | "yearly">("daily");

  // State Riwayat Shift Kasir
  const [shifts, setShifts] = useState<ShiftReportData[]>([]);
  const [shiftsLoading, setShiftsLoading] = useState(false);

  // State Produk & Kategori
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [stats, setStats] = useState<Stats>({
    totalProducts: 0,
    totalAssetValue: 0,
    lowStockCount: 0,
  });
  const [loading, setLoading] = useState(true);

  // Filter & Sorting Tabel Produk
  const [productStatusFilter, setProductStatusFilter] = useState<"active" | "archived" | "all">("active");
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [isDeletingProduct, setIsDeletingProduct] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterCategory, setFilterCategory] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<string>("name-asc");
  const [filterLowStockOnly, setFilterLowStockOnly] = useState(false);

  // Pagination & Pilihan Berapa Data yang Ditampilkan
  const [pageSize, setPageSize] = useState<number | "ALL">(15);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // State Manajemen User
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [userFormData, setUserFormData] = useState({
    name: "",
    username: "",
    password: "",
    role: "KARYAWAN" as "ADMIN" | "KARYAWAN",
  });
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [editUserFormData, setEditUserFormData] = useState({
    name: "",
    role: "KARYAWAN" as "ADMIN" | "KARYAWAN",
    password: "",
  });

  // State Laporan
  const [reportData, setReportData] = useState<ReportData | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [endDate, setEndDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [paymentFilter, setPaymentFilter] = useState<"ALL" | "CASH" | "QRIS" | "TRANSFER">("ALL");

  // State Void / Pembatalan Transaksi
  const [voidingTx, setVoidingTx] = useState<{ id: string; invoiceNumber: string; totalAmount: number } | null>(null);
  const [voidReasonInput, setVoidReasonInput] = useState("");
  const [isVoidSubmitting, setIsVoidSubmitting] = useState(false);

  // Modal Tambah Barang Baru
  const [showAddModal, setShowAddModal] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    categoryId: "",
    costPrice: 0,
    sellingPrice: 0,
    stock: 10,
    minStock: 5,
    barcode: "",
    sku: "",
    unitMode: "PCS_ONLY" as "PCS_ONLY" | "PACK_ONLY" | "BOTH",
    hasPack: false,
    packName: "",
    packQuantity: 10,
    packPrice: 0,
    packBarcode: "",
  });

  // Scanner kamera untuk form tambah barang & deteksi duplikat cerdas
  const [showAddCameraScanner, setShowAddCameraScanner] = useState(false);
  const [duplicateProductFound, setDuplicateProductFound] = useState<Product | null>(null);
  const [quickRestockQty, setQuickRestockQty] = useState<number>(10);
  const [isRestockingQuick, setIsRestockingQuick] = useState(false);

  // State Custom Kategori Dinamis
  const [showNewCategoryInline, setShowNewCategoryInline] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);

  // State Modal Kelola Kategori (Category Manager)
  const [showCategoryManagerModal, setShowCategoryManagerModal] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState("");
  const [isUpdatingCategory, setIsUpdatingCategory] = useState(false);
  const [isDeletingCategory, setIsDeletingCategory] = useState(false);
  const [newCatInput, setNewCatInput] = useState("");

  // State Reset Transaksi Demo Toko (Fresh Launch)
  const [showResetDemoModal, setShowResetDemoModal] = useState(false);
  const [resetConfirmInput, setResetConfirmInput] = useState("");
  const [isResettingDemo, setIsResettingDemo] = useState(false);

  // Modal Edit Barang
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editFormData, setEditFormData] = useState({
    name: "",
    categoryId: "",
    costPrice: 0,
    sellingPrice: 0,
    stock: 0,
    minStock: 5,
    barcode: "",
    sku: "",
    unitMode: "PCS_ONLY" as "PCS_ONLY" | "PACK_ONLY" | "BOTH",
    hasPack: false,
    packName: "",
    packQuantity: 10,
    packPrice: 0,
    packBarcode: "",
  });

  const [previewLabelUnit, setPreviewLabelUnit] = useState<"PCS" | "PACK">("PCS");
  const [barcodeModalUnit, setBarcodeModalUnit] = useState<"PCS" | "PACK">("PCS");

  const [submitting, setSubmitting] = useState(false);
  const [alertMsg, setAlertMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Modal Restock Cepat
  const [restockProduct, setRestockProduct] = useState<Product | null>(null);
  const [restockQty, setRestockQty] = useState<number>(10);
  const [isRestocking, setIsRestocking] = useState(false);

  // Modal Cetak Label Barcode Spesifik
  const [selectedProductForBarcode, setSelectedProductForBarcode] = useState<Product | null>(null);

  // Periksa autentikasi Admin
  useEffect(() => {
    async function checkAuth() {
      try {
        const res = await fetch("/api/auth/me");
        const data = await res.json();
        if (data.success && data.user) {
          if (data.user.role !== "ADMIN") {
            router.push("/pos?denied=admin_only");
            return;
          }
          setCurrentUser(data.user);
        } else {
          router.push("/login");
        }
      } catch (err) {
        console.error(err);
      }
    }
    checkAuth();
  }, [router]);

  const fetchProducts = useCallback(async (status?: string) => {
    try {
      const targetStatus = status || productStatusFilter;
      const res = await fetch(`/api/admin/products?status=${targetStatus}`);
      const data = await res.json();
      if (data.success) {
        setProducts(data.products);
        setStats(data.stats);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [productStatusFilter]);

  const fetchUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const res = await fetch("/api/admin/users");
      const data = await res.json();
      if (data.success) {
        setUsers(data.users);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setUsersLoading(false);
    }
  }, []);

  const fetchShifts = useCallback(async () => {
    setShiftsLoading(true);
    try {
      const res = await fetch("/api/admin/shifts");
      const data = await res.json();
      if (data.success && data.data) {
        setShifts(data.data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setShiftsLoading(false);
    }
  }, []);

  const fetchReports = useCallback(async (start = startDate, end = endDate) => {
    setReportLoading(true);
    try {
      const res = await fetch(`/api/admin/reports?startDate=${start}&endDate=${end}`);
      const data = await res.json();
      if (data.success) {
        setReportData(data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setReportLoading(false);
    }
  }, [startDate, endDate]);

  // Quick Preset Date Ranges
  const handleQuickPreset = (preset: "today" | "7days" | "30days" | "thisMonth") => {
    const formatD = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const today = new Date();
    const endStr = formatD(today);
    let startStr = endStr;

    if (preset === "7days") {
      const d = new Date();
      d.setDate(d.getDate() - 6);
      startStr = formatD(d);
    } else if (preset === "30days") {
      const d = new Date();
      d.setDate(d.getDate() - 29);
      startStr = formatD(d);
    } else if (preset === "thisMonth") {
      const d = new Date(today.getFullYear(), today.getMonth(), 1);
      startStr = formatD(d);
    }

    setStartDate(startStr);
    setEndDate(endStr);
    fetchReports(startStr, endStr);
  };

  // Ambil data kategori terbaru
  const fetchCategories = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/categories");
      const data = await res.json();
      if (data.success && data.categories) {
        setCategories(data.categories);
        return data.categories;
      }
    } catch (e) {
      console.error(e);
    }
    return [];
  }, []);

  // Ubah Nama Kategori
  const handleUpdateCategory = async (id: string) => {
    const name = editingCategoryName.trim();
    if (!name) return;
    setIsUpdatingCategory(true);
    try {
      const res = await fetch("/api/admin/categories", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, name }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || "Gagal mengubah kategori.");
        return;
      }
      setAlertMsg({ text: data.message, type: "success" });
      setEditingCategoryId(null);
      setEditingCategoryName("");
      await fetchCategories();
      await fetchProducts();
      setTimeout(() => setAlertMsg(null), 3000);
    } catch (e) {
      console.error(e);
      alert("Terjadi kesalahan.");
    } finally {
      setIsUpdatingCategory(false);
    }
  };

  // Hapus Kategori
  const handleDeleteCategory = async (cat: Category) => {
    const prodCount = cat._count?.products || 0;
    if (prodCount > 0) {
      alert(
        `Kategori "${cat.name}" tidak dapat dihapus karena masih digunakan oleh ${prodCount} barang. Silakan ubah kategori barang terkait terlebih dahulu.`
      );
      return;
    }
    if (!confirm(`Apakah Anda yakin ingin menghapus kategori "${cat.name}"?`)) return;

    setIsDeletingCategory(true);
    try {
      const res = await fetch(`/api/admin/categories?id=${cat.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || "Gagal menghapus kategori.");
        return;
      }
      setAlertMsg({ text: data.message, type: "success" });
      await fetchCategories();
      setTimeout(() => setAlertMsg(null), 3000);
    } catch (e) {
      console.error(e);
      alert("Terjadi kesalahan.");
    } finally {
      setIsDeletingCategory(false);
    }
  };

  // Tambah Kategori dari Modal Kelola Kategori
  const handleAddCategoryFromManager = async () => {
    const name = newCatInput.trim();
    if (!name) return;
    setIsCreatingCategory(true);
    try {
      const res = await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || "Gagal membuat kategori.");
        return;
      }
      setNewCatInput("");
      setAlertMsg({ text: data.message, type: "success" });
      await fetchCategories();
      setTimeout(() => setAlertMsg(null), 3000);
    } catch (e) {
      console.error(e);
      alert("Terjadi kesalahan.");
    } finally {
      setIsCreatingCategory(false);
    }
  };

  // Simpan Kategori Kustom Baru dari Modal Tambah Barang
  const handleCreateNewCategory = async () => {
    const name = newCategoryName.trim();
    if (!name) return;
    setIsCreatingCategory(true);
    try {
      const res = await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || "Gagal membuat kategori.");
        return;
      }

      await fetchCategories();
      setFormData((prev) => ({ ...prev, categoryId: data.category.id }));
      setEditFormData((prev) => ({ ...prev, categoryId: data.category.id }));
      setNewCategoryName("");
      setShowNewCategoryInline(false);
      setAlertMsg({ text: `Kategori "${name}" berhasil dibuat dan dipilih!`, type: "success" });
      setTimeout(() => setAlertMsg(null), 3000);
    } catch (err) {
      console.error(err);
      alert("Terjadi kesalahan jaringan.");
    } finally {
      setIsCreatingCategory(false);
    }
  };

  // Reset Seluruh Data Transaksi & Shift Uji Coba (Fresh Launch)
  const handleExecuteResetDemo = async () => {
    if (resetConfirmInput.trim().toUpperCase() !== "RESET") {
      alert('Mohon ketik kata "RESET" dengan tepat untuk mengonfirmasi.');
      return;
    }

    setIsResettingDemo(true);
    try {
      const res = await fetch("/api/admin/reports/reset-demo", {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || "Gagal mereset data.");
        return;
      }

      setShowResetDemoModal(false);
      setResetConfirmInput("");
      setAlertMsg({ text: data.message, type: "success" });
      fetchReports();
      fetchShifts();
      setTimeout(() => setAlertMsg(null), 5000);
    } catch (err) {
      console.error(err);
      alert("Terjadi kesalahan saat mereset data.");
    } finally {
      setIsResettingDemo(false);
    }
  };

  // Hapus Satuan Riwayat Shift Z-Report
  const handleDeleteShift = async (id: string) => {
    if (!confirm("Hapus baris data riwayat shift ini?")) return;
    try {
      const res = await fetch(`/api/admin/shifts?id=${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || "Gagal menghapus shift.");
        return;
      }
      setAlertMsg({ text: data.message, type: "success" });
      fetchShifts();
      setTimeout(() => setAlertMsg(null), 3000);
    } catch (e) {
      console.error(e);
      alert("Terjadi kesalahan.");
    }
  };

  useEffect(() => {
    let ignore = false;
    async function initData() {
      try {
        const [catRes, prodRes] = await Promise.all([
          fetch("/api/admin/categories"),
          fetch("/api/admin/products"),
        ]);
        const catData = await catRes.json();
        const prodData = await prodRes.json();
        if (!ignore) {
          if (catData.success) {
            setCategories(catData.categories);
            if (catData.categories.length > 0) {
              setFormData((prev) => ({ ...prev, categoryId: catData.categories[0].id }));
            }
          }
          if (prodData.success) {
            setProducts(prodData.products);
            setStats(prodData.stats);
          }
          setLoading(false);
        }
      } catch (err) {
        console.error(err);
        if (!ignore) setLoading(false);
      }
    }

    initData();
    return () => {
      ignore = true;
    };
  }, []);

  // Handler Logout
  const handleLogout = async () => {
    if (confirm("Apakah Anda yakin ingin keluar dari Backoffice Admin?")) {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    }
  };

  // Buka Modal Tambah Barang
  const handleOpenAddModal = () => {
    setDuplicateProductFound(null);
    setQuickRestockQty(10);
    setFormData({
      name: "",
      categoryId: categories[0]?.id || "",
      costPrice: 0,
      sellingPrice: 0,
      stock: 10,
      minStock: 5,
      barcode: "",
      sku: "",
      unitMode: "PCS_ONLY",
      hasPack: false,
      packName: "",
      packQuantity: 10,
      packPrice: 0,
      packBarcode: "",
    });
    setPreviewLabelUnit("PCS");
    setShowAddModal(true);
  };

  // Helper generate barcode toko otomatis jika barang tidak punya barcode kemasan pabrik
  const handleGenerateAutoBarcode = () => {
    const autoBarcode = "899" + Math.floor(100000000 + Math.random() * 900000000).toString();
    setFormData((prev) => ({
      ...prev,
      barcode: autoBarcode,
      packBarcode: prev.unitMode === "BOTH" ? autoBarcode + "P" : prev.packBarcode,
      sku: prev.sku || "",
    }));
    setDuplicateProductFound(null);
  };

  // Handler saat barcode discan atau diketik pada form tambah barang
  const handleBarcodeScanOrChange = (rawCode: string) => {
    const code = rawCode.trim();
    setFormData((prev) => ({
      ...prev,
      barcode: code,
      packBarcode: prev.unitMode === "BOTH" && code ? code + "P" : prev.packBarcode,
      sku: prev.sku || "",
    }));

    if (code.length >= 3) {
      const match = products.find(
        (p) => p.barcode === code || (p.packBarcode && p.packBarcode === code)
      );
      if (match) {
        setDuplicateProductFound(match);
      } else {
        setDuplicateProductFound(null);
      }
    } else {
      setDuplicateProductFound(null);
    }
  };

  // Eksekusi Quick Restock dari modal tambah jika barang sudah terdaftar
  const handleExecuteQuickRestock = async (productId: string, addQty: number) => {
    if (addQty <= 0) return;
    setIsRestockingQuick(true);
    try {
      const res = await fetch(`/api/admin/products/${productId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stockToAdd: addQty }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || "Gagal menambah stok.");
        return;
      }
      playBeepSound();
      setAlertMsg({
        text: `Stok berhasil ditambah +${addQty} untuk "${duplicateProductFound?.name}". Stok sekarang: ${data.product.stock}`,
        type: "success",
      });
      setShowAddModal(false);
      setDuplicateProductFound(null);
      fetchProducts();
      setTimeout(() => setAlertMsg(null), 4000);
    } catch (err) {
      console.error(err);
      alert("Terjadi kesalahan jaringan.");
    } finally {
      setIsRestockingQuick(false);
    }
  };

  // Simpan Master Produk Baru
  const handleSubmitNewProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      alert("Nama barang wajib diisi!");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setAlertMsg({ text: data.message || "Gagal menambahkan produk.", type: "error" });
        return;
      }

      setAlertMsg({ text: `Produk "${formData.name}" berhasil ditambahkan!`, type: "success" });
      setShowAddModal(false);
      fetchProducts();
      setTimeout(() => setAlertMsg(null), 4000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error";
      setAlertMsg({ text: "Gagal: " + msg, type: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  // Buka Modal Edit Produk
  const handleOpenEditProduct = (p: Product) => {
    setEditingProduct(p);
    const effectiveUnitMode: "PCS_ONLY" | "PACK_ONLY" | "BOTH" =
      p.unitMode === "PACK_ONLY" || p.unitMode === "BOTH" || p.unitMode === "PCS_ONLY"
        ? p.unitMode
        : p.hasPack
        ? (p.packQuantity === 1 ? "PACK_ONLY" : "BOTH")
        : "PCS_ONLY";

    setEditFormData({
      name: p.name,
      categoryId: p.categoryId,
      costPrice: p.costPrice,
      sellingPrice: p.sellingPrice,
      stock: p.stock,
      minStock: p.minStock,
      barcode: p.barcode,
      sku: p.sku,
      unitMode: effectiveUnitMode,
      hasPack: effectiveUnitMode === "PACK_ONLY" || effectiveUnitMode === "BOTH",
      packName: p.packName || "",
      packQuantity: p.packQuantity || (effectiveUnitMode === "PACK_ONLY" ? 1 : 10),
      packPrice: p.packPrice || (effectiveUnitMode === "PACK_ONLY" ? p.sellingPrice : 0),
      packBarcode: p.packBarcode || (p.barcode + "P"),
    });
  };

  // Simpan Update Produk
  const handleUpdateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;

    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/products/${editingProduct.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editFormData),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setAlertMsg({ text: data.message || "Gagal memperbarui produk.", type: "error" });
        return;
      }

      setAlertMsg({ text: `Perubahan produk "${editFormData.name}" berhasil disimpan!`, type: "success" });
      setEditingProduct(null);
      fetchProducts();
      setTimeout(() => setAlertMsg(null), 4000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error";
      setAlertMsg({ text: "Gagal: " + msg, type: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  // Buka Modal Kelola / Hapus Produk
  const handleDeleteProduct = (p: Product) => {
    setProductToDelete(p);
  };

  // Eksekusi Hapus Produk (force=true untuk hapus tuntas permanen, force=false untuk arsip)
  const executeDeleteProduct = async (force: boolean) => {
    if (!productToDelete) return;
    setIsDeletingProduct(true);
    try {
      const res = await fetch(`/api/admin/products/${productToDelete.id}?force=${force ? "true" : "false"}`, {
        method: "DELETE",
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        alert(data.message || "Gagal menghapus produk.");
        return;
      }

      setAlertMsg({ text: data.message || "Produk berhasil diproses.", type: "success" });
      setProductToDelete(null);
      fetchProducts(productStatusFilter);
      setTimeout(() => setAlertMsg(null), 4000);
    } catch (err) {
      console.error(err);
      alert("Terjadi kesalahan saat memproses produk.");
    } finally {
      setIsDeletingProduct(false);
    }
  };

  // Pulihkan Produk dari status Arsip kembali ke Etalase Aktif
  const handleRestoreProduct = async (p: Product) => {
    setIsDeletingProduct(true);
    try {
      const res = await fetch(`/api/admin/products/${p.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: true }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || "Gagal memulihkan produk.");
        return;
      }
      setAlertMsg({ text: `Produk "${p.name}" berhasil diaktifkan kembali ke etalase toko.`, type: "success" });
      setProductToDelete(null);
      fetchProducts(productStatusFilter);
      setTimeout(() => setAlertMsg(null), 4000);
    } catch (err) {
      console.error(err);
      alert("Terjadi kesalahan saat memulihkan produk.");
    } finally {
      setIsDeletingProduct(false);
    }
  };

  // Restock Produk
  const handleExecuteRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockProduct) return;

    setIsRestocking(true);
    try {
      const res = await fetch(`/api/admin/products/${restockProduct.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stockToAdd: restockQty }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        alert(data.message || "Gagal menambah stok.");
        return;
      }

      setAlertMsg({
        text: `Restock berhasil! Stok "${restockProduct.name}" bertambah +${restockQty} pcs.`,
        type: "success",
      });
      setRestockProduct(null);
      fetchProducts();
      setTimeout(() => setAlertMsg(null), 4000);
    } catch (err: unknown) {
      console.error(err);
      alert("Terjadi kesalahan sistem saat restock.");
    } finally {
      setIsRestocking(false);
    }
  };

  // Tambah User Karyawan / Admin Baru
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(userFormData),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        alert(data.message || "Gagal membuat user.");
        return;
      }

      setAlertMsg({ text: data.message, type: "success" });
      setShowAddUserModal(false);
      setUserFormData({ name: "", username: "", password: "", role: "KARYAWAN" });
      fetchUsers();
      setTimeout(() => setAlertMsg(null), 4000);
    } catch (err: unknown) {
      console.error(err);
      alert("Gagal menghubungi server.");
    } finally {
      setSubmitting(false);
    }
  };

  // Update User
  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/users/${editingUser.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editUserFormData),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        alert(data.message || "Gagal memperbarui user.");
        return;
      }

      setAlertMsg({ text: data.message, type: "success" });
      setEditingUser(null);
      fetchUsers();
      setTimeout(() => setAlertMsg(null), 4000);
    } catch (err: unknown) {
      console.error(err);
      alert("Gagal memperbarui user.");
    } finally {
      setSubmitting(false);
    }
  };

  // Hapus User
  const handleDeleteUser = async (u: UserAccount) => {
    if (!confirm(`Apakah yakin ingin menghapus akun "${u.name}" (${u.username})?`)) {
      return;
    }

    try {
      const res = await fetch(`/api/admin/users/${u.id}`, {
        method: "DELETE",
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        alert(data.message || "Gagal menghapus user.");
        return;
      }

      setAlertMsg({ text: data.message, type: "success" });
      fetchUsers();
      setTimeout(() => setAlertMsg(null), 4000);
    } catch (err) {
      console.error(err);
      alert("Terjadi kesalahan.");
    }
  };

  // Export Laporan ke Excel (Hanya transaksi valid yang bukan VOID)
  const handleExportExcel = async () => {
    if (!reportData || reportData.transactions.length === 0) {
      alert("Tidak ada data transaksi untuk diexport.");
      return;
    }

    const validTxs = reportData.transactions.filter((tx) => tx.status !== "VOIDED");
    if (validTxs.length === 0) {
      alert("Tidak ada transaksi aktif (non-void) untuk diexport.");
      return;
    }

    const formattedList: TransactionReportData[] = validTxs.map((tx) => ({
      invoiceNumber: tx.invoiceNumber,
      createdAt: tx.createdAt,
      cashierName: tx.cashier.name,
      paymentMethod: tx.paymentMethod,
      totalAmount: tx.totalAmount,
      totalCost: tx.totalCost,
      grossProfit: tx.totalAmount - tx.totalCost,
      itemCount: tx.items.reduce((s, i) => s + i.qty, 0),
    }));

    await exportTransactionsToExcel(formattedList, `${startDate} s/d ${endDate}`);
  };

  // Export Laporan ke PDF Resmi A4 (Hanya transaksi valid yang bukan VOID)
  const handleExportPdf = () => {
    if (!reportData || reportData.transactions.length === 0) {
      alert("Tidak ada data transaksi untuk dicetak.");
      return;
    }

    const validTxs = reportData.transactions.filter((tx) => tx.status !== "VOIDED");
    if (validTxs.length === 0) {
      alert("Tidak ada transaksi aktif (non-void) untuk dicetak.");
      return;
    }

    const formattedList: TransactionReportData[] = validTxs.map((tx) => ({
      invoiceNumber: tx.invoiceNumber,
      createdAt: tx.createdAt,
      cashierName: tx.cashier.name,
      paymentMethod: tx.paymentMethod,
      totalAmount: tx.totalAmount,
      totalCost: tx.totalCost,
      grossProfit: tx.totalAmount - tx.totalCost,
      itemCount: tx.items.reduce((s, i) => s + i.qty, 0),
    }));

    exportTransactionsToPdf(formattedList, `${startDate} s/d ${endDate}`);
  };

  // Batalkan Transaksi (VOID) & Auto-Restock Barang
  const handleVoidTransaction = async () => {
    if (!voidingTx) return;
    if (!voidReasonInput.trim()) {
      alert("Mohon masukkan alasan pembatalan transaksi.");
      return;
    }

    try {
      setIsVoidSubmitting(true);
      const res = await fetch(`/api/admin/transactions/${voidingTx.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: voidReasonInput.trim() }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        alert(data.message || "Gagal membatalkan transaksi.");
        return;
      }

      setAlertMsg({
        text: `Transaksi ${voidingTx.invoiceNumber} berhasil dibatalkan (VOID). Seluruh stok item telah dikembalikan otomatis ke gudang!`,
        type: "success",
      });
      setVoidingTx(null);
      setVoidReasonInput("");
      fetchReports();
      fetchProducts();
      setTimeout(() => setAlertMsg(null), 5000);
    } catch (err) {
      console.error("Void transaction error:", err);
      alert("Terjadi kesalahan sistem saat membatalkan transaksi.");
    } finally {
      setIsVoidSubmitting(false);
    }
  };

  // Filter & Sort Produk
  const filteredProducts = products
    .filter((p) => {
      const q = searchTerm.toLowerCase().trim();
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.category?.name && p.category.name.toLowerCase().includes(q)) ||
        (p.packBarcode && p.packBarcode.toLowerCase().includes(q));
      const matchCat = filterCategory === "ALL" || p.categoryId === filterCategory;
      const matchLowStock = !filterLowStockOnly || p.stock <= p.minStock;
      return matchSearch && matchCat && matchLowStock;
    })
    .sort((a, b) => {
      if (sortBy === "name-asc") return a.name.localeCompare(b.name);
      if (sortBy === "name-desc") return b.name.localeCompare(a.name);
      if (sortBy === "stock-asc") return a.stock - b.stock;
      if (sortBy === "stock-desc") return b.stock - a.stock;
      if (sortBy === "price-desc") return b.sellingPrice - a.sellingPrice;
      if (sortBy === "price-asc") return a.sellingPrice - b.sellingPrice;
      return 0;
    });

  // Kalkulasi Pagination & Baris Data
  const totalItems = filteredProducts.length;
  const pageSizeNumber = pageSize === "ALL" ? (totalItems || 1) : pageSize;
  const totalPages = pageSize === "ALL" || totalItems === 0 ? 1 : Math.ceil(totalItems / pageSizeNumber);
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages || 1);
  const startIndex = pageSize === "ALL" ? 0 : (safeCurrentPage - 1) * pageSizeNumber;
  const endIndex = pageSize === "ALL" ? totalItems : startIndex + pageSizeNumber;
  const paginatedProducts = filteredProducts.slice(startIndex, endIndex);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
      {/* Top Navbar Admin - Bersih & Ritel Modern */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 shadow-xs sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <img
            src="/brand/logo-white-bg.png"
            alt="FOCUS MARAJA"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl object-contain bg-white border border-slate-200 p-0.5 shadow-xs shrink-0"
          />
          <div>
            <h1 className="text-sm sm:text-base font-black leading-tight text-slate-900 flex items-center gap-2">
              FOCUS MARAJA BACKOFFICE
              <span className="text-[10px] bg-slate-900 text-white px-2 py-0.5 rounded-full font-bold">
                PORTAL PEMILIK
              </span>
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-500">Fotokopi • ATK • Studio • Inventaris &amp; Laporan</p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-4 text-sm w-full sm:w-auto justify-end">
          {/* Akun Admin Login */}
          <div className="flex items-center gap-2 bg-slate-100 px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200">
            <User className="w-4 h-4 text-slate-600 shrink-0" />
            <span className="text-slate-800 font-bold text-xs truncate max-w-[120px]">{currentUser?.name || "Owner Toko"}</span>
            <span className="text-[9px] sm:text-[10px] font-mono bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded uppercase font-bold">
              ADMIN
            </span>
          </div>

          {/* Tombol ke Layar Kasir */}
          <a
            href="/pos"
            className="flex items-center gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white px-3 sm:px-3.5 py-1.5 rounded-xl font-bold transition shadow-xs whitespace-nowrap"
          >
            <ShoppingCart className="w-4 h-4" />
            <span className="hidden sm:inline">Layar Kasir (POS)</span>
            <span className="sm:hidden">Kasir</span>
          </a>

          {/* Tombol Logout */}
          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-1.5 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2.5 sm:px-3 py-1.5 rounded-xl border border-rose-200 transition font-bold whitespace-nowrap"
            title="Keluar dari akun admin"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </header>

      {/* Main Tabs Navigation */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-2.5 shadow-xs sticky top-[57px] sm:top-[61px] z-30 overflow-x-auto scrollbar-none">
        <div className="max-w-7xl mx-auto flex items-center gap-2 sm:gap-3 min-w-max">
          {/* 1. Manajemen Stok & Master Barang */}
          <button
            type="button"
            onClick={() => setActiveTab("inventory")}
            className={`flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-black rounded-xl transition whitespace-nowrap ${
              activeTab === "inventory"
                ? "bg-emerald-600 text-white shadow-md shadow-emerald-500/25 ring-2 ring-emerald-400/20"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Boxes className="w-4 h-4" />
            <span>Manajemen Stok & Master Barang</span>
          </button>

          {/* 2. Paket Bundling Promo */}
          <button
            type="button"
            onClick={() => setActiveTab("bundles")}
            className={`flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-black rounded-xl transition whitespace-nowrap ${
              activeTab === "bundles"
                ? "bg-blue-600 text-white shadow-md shadow-blue-500/25 ring-2 ring-blue-400/20"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Package className="w-4 h-4" />
            <span>Paket Bundling Promo</span>
          </button>

          {/* 3. Pengeluaran & Belanja Toko */}
          <button
            type="button"
            onClick={() => setActiveTab("expenses")}
            className={`flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-black rounded-xl transition whitespace-nowrap ${
              activeTab === "expenses"
                ? "bg-rose-600 text-white shadow-md shadow-rose-500/25 ring-2 ring-rose-400/20"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Wallet className="w-4 h-4" />
            <span>Pengeluaran & Belanja Toko</span>
          </button>

          {/* 4. Rekap Tutup Shift Kasir (Z-Report) */}
          <button
            type="button"
            onClick={() => {
              setActiveTab("shifts");
              fetchShifts();
            }}
            className={`flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-black rounded-xl transition whitespace-nowrap ${
              activeTab === "shifts"
                ? "bg-amber-600 text-white shadow-md shadow-amber-500/25 ring-2 ring-amber-400/20"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Coins className="w-4 h-4" />
            <span>Rekap Tutup Shift Kasir (Z-Report)</span>
          </button>

          {/* 5. Laporan Penjualan & Statistik Laba */}
          <button
            type="button"
            onClick={() => {
              setActiveTab("reports");
              fetchReports();
            }}
            className={`flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-black rounded-xl transition whitespace-nowrap ${
              activeTab === "reports"
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-500/25 ring-2 ring-indigo-400/20"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Laporan Penjualan & Statistik Laba</span>
          </button>

          {/* 6. Kelola Karyawan & Role (RBAC) */}
          <button
            type="button"
            onClick={() => {
              setActiveTab("users");
              fetchUsers();
            }}
            className={`flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-black rounded-xl transition whitespace-nowrap ${
              activeTab === "users"
                ? "bg-purple-600 text-white shadow-md shadow-purple-500/25 ring-2 ring-purple-400/20"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Kelola Karyawan & Role (RBAC)</span>
          </button>

          {/* 7. Pengaturan Toko & QRIS */}
          <button
            type="button"
            onClick={() => setActiveTab("settings")}
            className={`flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-black rounded-xl transition whitespace-nowrap ${
              activeTab === "settings"
                ? "bg-slate-900 text-white shadow-md shadow-slate-900/25 ring-2 ring-slate-400/20"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Settings className="w-4 h-4" />
            <span>Pengaturan Toko & QRIS</span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="p-3.5 sm:p-6 max-w-7xl w-full mx-auto space-y-4 sm:space-y-6 flex-1">
        {/* Toast Notifikasi */}
        {alertMsg && (
          <div
            className={`p-4 rounded-xl text-sm font-semibold flex items-center gap-2 shadow-sm animate-in fade-in duration-200 ${
              alertMsg.type === "success"
                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                : "bg-rose-50 text-rose-800 border border-rose-200"
            }`}
          >
            {alertMsg.type === "success" ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            )}
            <span>{alertMsg.text}</span>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 1: MANAJEMEN INVENTARIS & MASTER BARANG                              */}
        {/* ========================================================================= */}
        {activeTab === "inventory" && (
          <div className="space-y-4 sm:space-y-6">
            {/* Dashboard Cards Statistik Inventaris */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-5">
              <div
                onClick={() => {
                  setFilterLowStockOnly(false);
                  setCurrentPage(1);
                }}
                className={`p-4 sm:p-5 rounded-2xl border shadow-sm flex items-center justify-between cursor-pointer transition ${
                  !filterLowStockOnly ? "bg-gradient-to-br from-white to-blue-50/40 border-blue-200/80" : "bg-white/60 border-slate-200 hover:border-blue-300"
                }`}
                title="Semua Produk Aktif"
              >
                <div>
                  <span className="text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Total Jenis Produk
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1">{stats.totalProducts} Item</div>
                  <span className="text-xs text-blue-700 font-semibold">Aktif di etalase toko</span>
                </div>
                <div className="w-11 h-11 sm:w-12 sm:h-12 bg-blue-100 text-blue-700 rounded-2xl flex items-center justify-center shrink-0 shadow-xs">
                  <Boxes className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
              </div>

              <div className="bg-gradient-to-br from-white to-emerald-50/40 p-4 sm:p-5 rounded-2xl border border-emerald-200/80 shadow-sm flex items-center justify-between">
                <div>
                  <span className="text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Nilai Aset Modal Toko
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-emerald-700 mt-1">
                    Rp {stats.totalAssetValue.toLocaleString("id-ID")}
                  </div>
                  <span className="text-xs text-emerald-700 font-semibold">Total HPP seluruh stok fisik</span>
                </div>
                <div className="w-11 h-11 sm:w-12 sm:h-12 bg-emerald-100 text-emerald-700 rounded-2xl flex items-center justify-center shrink-0 shadow-xs">
                  <DollarSign className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
              </div>

              <div
                onClick={() => {
                  setFilterLowStockOnly((prev) => !prev);
                  setCurrentPage(1);
                }}
                className={`p-4 sm:p-5 rounded-2xl border shadow-sm flex items-center justify-between cursor-pointer transition ${
                  filterLowStockOnly
                    ? "bg-rose-50 border-rose-400 ring-2 ring-rose-300"
                    : "bg-white border-slate-200 hover:border-rose-300"
                }`}
                title="Klik untuk memfilter daftar barang yang stoknya kritis"
              >
                <div>
                  <span className="text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                    Peringatan Stok Kritis
                    {filterLowStockOnly && (
                      <span className="text-[9px] bg-rose-600 text-white px-1.5 py-0.2 rounded font-bold">
                        DIFILTER
                      </span>
                    )}
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-rose-600 mt-1">{stats.lowStockCount} Produk</div>
                  <span className="text-xs text-rose-600 font-bold">
                    {filterLowStockOnly ? "Klik untuk reset filter" : "Klik untuk filter stok kritis"}
                  </span>
                </div>
                <div className="w-11 h-11 sm:w-12 sm:h-12 bg-rose-50 text-rose-600 rounded-xl flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
              </div>
            </div>

            {/* Tabel Master Data Barang & Kontrol Filter */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3.5">
                <div>
                  <h2 className="font-extrabold text-slate-900 text-base sm:text-lg">Master Data Inventaris ATK</h2>
                  <p className="text-xs text-slate-500 font-medium">
                    Input produk baru, generate barcode, edit data, dan pantau stok realtime
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full md:w-auto">
                  {/* Filter Status Aktif vs Arsip */}
                  <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-300 shadow-2xs">
                    <button
                      type="button"
                      onClick={() => {
                        setProductStatusFilter("active");
                        setCurrentPage(1);
                        fetchProducts("active");
                      }}
                      className={`px-2.5 sm:px-3 py-1.5 text-xs font-black rounded-lg transition ${
                        productStatusFilter === "active"
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Aktif ({stats.totalProducts})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProductStatusFilter("archived");
                        setCurrentPage(1);
                        fetchProducts("archived");
                      }}
                      className={`px-2.5 sm:px-3 py-1.5 text-xs font-black rounded-lg transition ${
                        productStatusFilter === "archived"
                          ? "bg-amber-600 text-white shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Arsip ({stats.archivedCount || 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProductStatusFilter("all");
                        setCurrentPage(1);
                        fetchProducts("all");
                      }}
                      className={`px-2 sm:px-3 py-1.5 text-xs font-black rounded-lg transition ${
                        productStatusFilter === "all"
                          ? "bg-slate-900 text-white shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Semua
                    </button>
                  </div>

                  {/* Filter Kategori */}
                  <select
                    value={filterCategory}
                    onChange={(e) => {
                      setFilterCategory(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="px-2.5 sm:px-3 py-2 text-xs font-bold text-slate-800 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-2xs"
                  >
                    <option value="ALL">Semua Kategori</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                  {/* Filter Sorting A-Z */}
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="px-2.5 sm:px-3 py-2 text-xs font-bold text-slate-800 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-2xs"
                  >
                    <option value="name-asc">Urutan: Nama (A - Z)</option>
                    <option value="name-desc">Urutan: Nama (Z - A)</option>
                    <option value="stock-asc">Urutan: Stok Terendah</option>
                    <option value="stock-desc">Urutan: Stok Tertinggi</option>
                    <option value="price-desc">Urutan: Harga Tertinggi</option>
                    <option value="price-asc">Urutan: Harga Terendah</option>
                  </select>

                  {/* Pilihan Berapa Data yang Ditampilkan (Page Size) */}
                  <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 px-2.5 py-1.5 rounded-xl shadow-2xs">
                    <span className="text-[11px] font-bold text-slate-600 whitespace-nowrap">Tampilkan:</span>
                    <select
                      value={pageSize}
                      onChange={(e) => {
                        const val = e.target.value === "ALL" ? "ALL" : Number(e.target.value);
                        setPageSize(val);
                        setCurrentPage(1);
                      }}
                      className="bg-transparent text-xs font-extrabold text-slate-900 focus:outline-none cursor-pointer"
                      title="Pilih jumlah baris produk yang ditampilkan"
                    >
                      <option value={10}>10 Baris</option>
                      <option value={15}>15 Baris</option>
                      <option value={25}>25 Baris</option>
                      <option value={50}>50 Baris</option>
                      <option value={100}>100 Baris</option>
                      <option value="ALL">Semua Data</option>
                    </select>
                  </div>

                  {/* Search Input dengan Kontras Jelas */}
                  <div className="relative flex-1 sm:flex-none">
                    <Search className="w-4 h-4 text-slate-600 absolute left-3 top-2.5 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Cari nama / barcode / SKU..."
                      value={searchTerm}
                      onChange={(e) => {
                        setSearchTerm(e.target.value);
                        setCurrentPage(1);
                      }}
                      className="pl-9 pr-3 py-2 text-xs font-semibold text-slate-900 placeholder:text-slate-400 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 w-full sm:w-48 md:w-56 shadow-2xs"
                    />
                  </div>

                  {/* Tombol Kelola Kategori & Tambah Barang Baru */}
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setShowCategoryManagerModal(true)}
                      className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border-2 border-slate-300 active:scale-95 text-xs font-bold rounded-xl transition shadow-2xs cursor-pointer"
                      title="Kelola & Edit Kategori Produk"
                    >
                      <FolderTree className="w-3.5 h-3.5 text-slate-600" />
                      <span>Kelola Kategori</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenAddModal}
                      className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-bold rounded-xl transition shadow-sm cursor-pointer shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Tambah Barang Baru</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Tabel Produk dengan Internal Scrollbar & Sticky Header */}
              <div className="overflow-x-auto max-h-[530px] overflow-y-auto rounded-xl border border-slate-200 relative shadow-2xs">
                {loading ? (
                  <div className="p-10 text-center text-slate-600 font-bold text-sm">Memuat data produk...</div>
                ) : filteredProducts.length === 0 ? (
                  <div className="p-10 text-center text-slate-500 font-medium text-sm">
                    Tidak ada produk yang cocok dengan pencarian / filter.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-100 text-slate-800 font-extrabold uppercase tracking-wider sticky top-0 z-10 shadow-xs border-b border-slate-200">
                      <tr>
                        <th className="py-3.5 px-4 whitespace-nowrap min-w-[220px] bg-slate-100">Nama Produk</th>
                        <th className="py-3.5 px-4 whitespace-nowrap min-w-[160px] bg-slate-100">Kategori</th>
                        <th className="py-3.5 px-4 whitespace-nowrap min-w-[130px] bg-slate-100">Barcode</th>
                        <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[140px] bg-slate-100">Harga Modal (HPP)</th>
                        <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[120px] bg-slate-100">Harga Jual</th>
                        <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[120px] bg-slate-100">Margin / Pcs</th>
                        <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[120px] bg-slate-100">Sisa Stok</th>
                        <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[200px] bg-slate-100">Aksi Manajemen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-800 font-medium">
                      {paginatedProducts.map((p) => {
                        const margin = p.sellingPrice - p.costPrice;
                        const isLowStock = p.stock <= p.minStock;

                        return (
                          <tr key={p.id} className="hover:bg-slate-50 transition">
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="font-bold text-slate-900 text-sm flex items-center gap-2">
                                <span>{p.name}</span>
                                {p.isActive === false && (
                                  <span className="text-[9px] font-black bg-amber-100 text-amber-900 px-1.5 py-0.2 rounded border border-amber-300">
                                    DIARSIPKAN
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                <span className="text-[11px] text-slate-500 font-mono font-semibold">SKU: {p.sku}</span>
                                {p.unitMode === "PACK_ONLY" ? (
                                  <span className="text-[10px] font-black bg-amber-50 text-amber-800 px-2 py-0.5 rounded border border-amber-200">
                                    📦 Khusus {p.packName || "Pack"}
                                  </span>
                                ) : p.unitMode === "BOTH" || (p.hasPack && p.packPrice) ? (
                                  <span className="text-[10px] font-black bg-blue-50 text-blue-700 px-2 py-0.5 rounded border border-blue-200">
                                    🔄 Ecer &amp; {p.packName || "Pack"} (@{p.packQuantity}pcs): Rp {(p.packPrice || 0).toLocaleString("id-ID")}
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded border border-slate-200">
                                    🏷️ Eceran (Pcs)
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="inline-block bg-slate-100 text-slate-800 font-bold px-2.5 py-1 rounded-md text-xs border border-slate-300 shadow-2xs">
                                {p.category.name}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedProductForBarcode(p);
                                  setBarcodeModalUnit(p.unitMode === "PACK_ONLY" ? "PACK" : "PCS");
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-800 hover:text-blue-700 transition border border-slate-300 font-mono font-bold text-xs group shadow-2xs"
                                title="Klik untuk lihat gambar barcode & unduh PNG / cetak stiker"
                              >
                                <QrCode className="w-3.5 h-3.5 text-slate-500 group-hover:text-blue-600" />
                                <span>{p.barcode}</span>
                              </button>
                            </td>
                            <td className="py-3 px-4 text-right text-slate-700 font-semibold whitespace-nowrap">
                              Rp {p.costPrice.toLocaleString("id-ID")}
                            </td>
                            <td className="py-3 px-4 text-right font-black text-slate-900 whitespace-nowrap">
                              Rp {p.sellingPrice.toLocaleString("id-ID")}
                            </td>
                            <td className="py-3 px-4 text-right font-bold text-emerald-700 whitespace-nowrap">
                              +Rp {margin.toLocaleString("id-ID")}
                            </td>
                            <td className="py-3 px-4 text-center whitespace-nowrap">
                              <span
                                className={`px-3 py-1 rounded-full font-black text-xs inline-flex items-center justify-center border shadow-2xs ${
                                  isLowStock
                                    ? "bg-rose-100 text-rose-900 border-rose-300 animate-pulse"
                                    : "bg-emerald-100 text-emerald-950 border-emerald-300"
                                }`}
                              >
                                {p.unitMode === "PACK_ONLY" ? `${p.stock} ${p.packName || "pack"}` : `${p.stock} pcs`}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-center whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {/* Tombol Restock */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRestockProduct(p);
                                    setRestockQty(10);
                                  }}
                                  className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-emerald-200"
                                  title="Tambah Stok Masuk"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>Restock</span>
                                </button>

                                {/* Tombol Edit Barang */}
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditProduct(p)}
                                  className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-amber-200"
                                  title="Edit Informasi Barang & Harga"
                                >
                                  <Edit className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>

                                {/* Tombol Cetak Barcode */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedProductForBarcode(p);
                                    setBarcodeModalUnit(p.unitMode === "PACK_ONLY" ? "PACK" : "PCS");
                                  }}
                                  className="p-1.5 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded-lg transition inline-flex items-center gap-1 font-bold border border-blue-200"
                                  title="Preview & Cetak Barcode Stiker"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  <span>Barcode</span>
                                </button>

                                {/* Tombol Pulihkan jika status Arsip */}
                                {p.isActive === false && (
                                  <button
                                    type="button"
                                    onClick={() => handleRestoreProduct(p)}
                                    className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-emerald-200"
                                    title="Aktifkan Kembali ke Etalase Kasir"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Pulihkan</span>
                                  </button>
                                )}

                                {/* Tombol Hapus Barang */}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteProduct(p)}
                                  className="p-1.5 text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded-lg transition border border-rose-200"
                                  title="Hapus / Kelola Produk"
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
                )}
              </div>

              {/* Status Bar Tabel & Pagination Navigasi (Pilihan Berapa Data Muncul) */}
              <div className="px-4 sm:px-5 py-3 sm:py-3.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 font-semibold flex flex-col md:flex-row items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-center md:text-left">
                  <span>
                    Menampilkan <b>{totalItems === 0 ? 0 : startIndex + 1} - {Math.min(endIndex, totalItems)}</b> dari total <b>{totalItems}</b> produk
                    {pageSize !== "ALL" && totalPages > 1 && ` • Halaman ${safeCurrentPage} dari ${totalPages}`}
                  </span>
                  {filterLowStockOnly && (
                    <span className="text-rose-700 font-bold bg-rose-100 px-2 py-0.5 rounded text-[11px] border border-rose-200">
                      Filter Stok Kritis
                    </span>
                  )}
                </div>

                {/* Kontrol Navigasi Halaman (Pagination Buttons - Smart Sliding Window) */}
                {pageSize !== "ALL" && totalPages > 1 && (
                  <div className="flex items-center gap-1">
                    {/* Tombol Halaman Pertama (<<) */}
                    <button
                      type="button"
                      onClick={() => setCurrentPage(1)}
                      disabled={safeCurrentPage === 1}
                      title="Halaman Pertama"
                      className="p-1.5 sm:px-2 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-white text-slate-700 font-bold rounded-lg transition shadow-2xs flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronsLeft className="w-3.5 h-3.5" />
                    </button>

                    {/* Tombol Sebelumnya (<) */}
                    <button
                      type="button"
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={safeCurrentPage === 1}
                      title="Halaman Sebelumnya"
                      className="px-2 sm:px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-white text-slate-700 font-bold rounded-lg transition shadow-2xs flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline text-xs">Sebelumnya</span>
                    </button>

                    {/* Tombol Nomor Halaman dengan Smart Sliding Window */}
                    {getPaginationItems(safeCurrentPage, totalPages).map((item, idx) => {
                      if (typeof item === "string") {
                        return (
                          <span
                            key={`ellipsis-${idx}`}
                            className="w-5 sm:w-7 text-center text-slate-400 font-bold select-none text-xs"
                          >
                            ...
                          </span>
                        );
                      }
                      const pageNum = item as number;
                      const isActive = safeCurrentPage === pageNum;
                      return (
                        <button
                          key={pageNum}
                          type="button"
                          onClick={() => setCurrentPage(pageNum)}
                          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg font-bold text-xs transition cursor-pointer ${
                            isActive
                              ? "bg-emerald-600 text-white shadow-xs"
                              : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 shadow-2xs"
                          }`}
                        >
                          {pageNum}
                        </button>
                      );
                    })}

                    {/* Tombol Selanjutnya (>) */}
                    <button
                      type="button"
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      disabled={safeCurrentPage === totalPages}
                      title="Halaman Selanjutnya"
                      className="px-2 sm:px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-white text-slate-700 font-bold rounded-lg transition shadow-2xs flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <span className="hidden sm:inline text-xs">Selanjutnya</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>

                    {/* Tombol Halaman Terakhir (>>) */}
                    <button
                      type="button"
                      onClick={() => setCurrentPage(totalPages)}
                      disabled={safeCurrentPage === totalPages}
                      title="Halaman Terakhir"
                      className="p-1.5 sm:px-2 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-white text-slate-700 font-bold rounded-lg transition shadow-2xs flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronsRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-3 w-full md:w-auto justify-between md:justify-end">
                  {/* Selector Pilihan Baris di Footer */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-500 font-medium">Data:</span>
                    <select
                      value={pageSize}
                      onChange={(e) => {
                        const val = e.target.value === "ALL" ? "ALL" : Number(e.target.value);
                        setPageSize(val);
                        setCurrentPage(1);
                      }}
                      className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 shadow-2xs focus:outline-none"
                    >
                      <option value={10}>10 Baris</option>
                      <option value={15}>15 Baris</option>
                      <option value={25}>25 Baris</option>
                      <option value={50}>50 Baris</option>
                      <option value={100}>100 Baris</option>
                      <option value="ALL">Semua Data</option>
                    </select>
                  </div>

                  <span>
                    Total Aset: <b className="text-emerald-700">Rp {stats.totalAssetValue.toLocaleString("id-ID")}</b>
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: LAPORAN PENJUALAN BERTINGKAT & STATISTIK VISUAL                     */}
        {/* ========================================================================= */}
        {activeTab === "reports" && (
          <div className="space-y-4 sm:space-y-6">
            {/* Filter Rentang Tanggal, Quick Preset & Tombol Export (Fully Responsive HP/Tablet/Desktop) */}
            <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col gap-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                {/* Pilihan Tingkatan Laporan */}
                <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setReportSubTab("daily")}
                    className={`px-2.5 sm:px-3 py-1.5 text-xs font-bold rounded-lg transition text-center ${
                      reportSubTab === "daily" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Harian
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportSubTab("monthly")}
                    className={`px-2.5 sm:px-3 py-1.5 text-xs font-bold rounded-lg transition text-center ${
                      reportSubTab === "monthly" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Bulanan
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportSubTab("yearly")}
                    className={`px-2.5 sm:px-3 py-1.5 text-xs font-bold rounded-lg transition text-center ${
                      reportSubTab === "yearly" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Tahunan
                  </button>
                </div>

                {/* Quick Preset Buttons */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => handleQuickPreset("today")}
                    className="px-2.5 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition text-center shadow-2xs"
                  >
                    Hari Ini
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickPreset("7days")}
                    className="px-2.5 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition text-center shadow-2xs"
                  >
                    7 Hari Terakhir
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickPreset("30days")}
                    className="px-2.5 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition text-center shadow-2xs"
                  >
                    30 Hari Terakhir
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickPreset("thisMonth")}
                    className="px-2.5 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition text-center shadow-2xs"
                  >
                    Bulan Ini
                  </button>
                </div>
              </div>

              {/* Form Filter Tanggal & Export */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
                  <div className="flex items-center gap-2 flex-1">
                    <span className="text-xs font-bold text-slate-600 shrink-0 w-8 sm:w-auto">Dari:</span>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 border-2 border-slate-300 text-slate-900 font-bold rounded-xl text-xs focus:outline-none focus:border-blue-600 shadow-2xs"
                    />
                  </div>
                  <div className="flex items-center gap-2 flex-1">
                    <span className="text-xs font-bold text-slate-600 shrink-0 w-8 sm:w-auto">s/d:</span>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 border-2 border-slate-300 text-slate-900 font-bold rounded-xl text-xs focus:outline-none focus:border-blue-600 shadow-2xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => fetchReports()}
                    className="w-full sm:w-auto px-4 py-2 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white rounded-xl text-xs font-bold transition shadow-xs shrink-0 text-center"
                  >
                    Terapkan
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full lg:w-auto">
                  <button
                    type="button"
                    onClick={() => setShowResetDemoModal(true)}
                    className="flex items-center justify-center gap-1.5 px-3 py-2 bg-rose-50 hover:bg-rose-100 border border-rose-300 active:scale-95 text-rose-700 text-xs font-bold rounded-xl transition shadow-xs cursor-pointer col-span-2 sm:col-span-1"
                    title="Bersihkan transaksi uji coba untuk grand opening"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Reset Data Percobaan</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    className="flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-bold rounded-xl transition shadow-xs"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Excel (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    className="flex items-center justify-center gap-1.5 px-3 py-2 bg-rose-600 hover:bg-rose-700 active:scale-95 text-white text-xs font-bold rounded-xl transition shadow-xs"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Cetak PDF</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Metrik Ringkasan Finansial 6-Grid Modern */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
              <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-sm">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  {reportSubTab === "daily" ? "Omzet Hari Ini" : "Total Omzet"}
                </span>
                <div className="text-base sm:text-xl font-black text-blue-600 mt-1 truncate">
                  Rp{" "}
                  {(reportSubTab === "daily"
                    ? reportData?.daily.revenue || 0
                    : reportData?.rangeSummary.revenue || 0
                  ).toLocaleString("id-ID")}
                </div>
                <span className="text-[10px] text-slate-400">Total kotor</span>
              </div>

              <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-sm">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  {reportSubTab === "daily" ? "HPP Hari Ini" : "Total Modal (HPP)"}
                </span>
                <div className="text-base sm:text-xl font-black text-slate-800 mt-1 truncate">
                  Rp{" "}
                  {(reportSubTab === "daily"
                    ? reportData?.daily.cost || 0
                    : reportData?.rangeSummary.cost || 0
                  ).toLocaleString("id-ID")}
                </div>
                <span className="text-[10px] text-slate-400">Modal pokok</span>
              </div>

              <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-sm">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  {reportSubTab === "daily" ? "Laba Bersih Hari Ini" : "Keuntungan Bersih"}
                </span>
                {(() => {
                  const currentProfit =
                    reportSubTab === "daily"
                      ? reportData?.daily.profit || 0
                      : reportData?.rangeSummary.profit || 0;
                  const isNegative = currentProfit < 0;

                  return (
                    <>
                      <div
                        className={`text-base sm:text-xl font-black mt-1 truncate ${
                          isNegative ? "text-rose-600" : "text-emerald-600"
                        }`}
                      >
                        {isNegative
                          ? `-Rp ${Math.abs(currentProfit).toLocaleString("id-ID")}`
                          : `Rp ${currentProfit.toLocaleString("id-ID")}`}
                      </div>
                      <span
                        className={`text-[10px] font-bold flex items-center gap-0.5 mt-0.5 ${
                          isNegative ? "text-rose-600" : "text-emerald-600"
                        }`}
                      >
                        <TrendingUp className={`w-3 h-3 ${isNegative ? "rotate-180 text-rose-600" : ""}`} />{" "}
                        {isNegative ? "Defisit Laba Kotor" : "Laba Kotor Toko"}
                      </span>
                    </>
                  );
                })()}
              </div>

              <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-sm">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Jumlah Transaksi
                </span>
                <div className="text-base sm:text-xl font-black text-slate-900 mt-1 truncate">
                  {(reportSubTab === "daily"
                    ? reportData?.daily.transactionCount || 0
                    : reportData?.rangeSummary.transactionCount || 0)}{" "}
                  Struk
                </div>
                <span className="text-[10px] text-slate-400">Struk tercetak</span>
              </div>

              <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-sm">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Rata-rata Transaksi (AOV)
                </span>
                <div className="text-base sm:text-xl font-black text-purple-600 mt-1 truncate">
                  Rp {(reportData?.rangeSummary.aov || 0).toLocaleString("id-ID")}
                </div>
                <span className="text-[10px] text-slate-400">Omzet / Struk</span>
              </div>

              <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-sm">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Margin Laba (%)
                </span>
                <div className="text-base sm:text-xl font-black text-emerald-700 mt-1 truncate">
                  {reportData?.rangeSummary.marginPercent || "0"}%
                </div>
                <span className="text-[10px] text-emerald-600 font-bold">Rasio Keuntungan</span>
              </div>
            </div>

            {/* Rincian Pemasukan per Metode Pembayaran (Tunai, QRIS, Transfer) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Tunai / Cash */}
              {(() => {
                const cashData = reportData?.paymentMethods.find((p) => (p.method || "").toUpperCase() === "CASH");
                const cashTotal = cashData?.total || 0;
                const cashCount =
                  cashData?.count ??
                  (reportData?.transactions.filter((t) => (t.paymentMethod || "").toUpperCase() === "CASH" && t.status !== "VOIDED").length ?? 0);
                return (
                  <div className="bg-emerald-50/70 border-2 border-emerald-200 p-3.5 sm:p-4 rounded-2xl flex items-center justify-between shadow-xs">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black shadow-xs shrink-0">
                        <Banknote className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-[10px] font-extrabold text-emerald-800 uppercase tracking-wider block">
                          Penerimaan Tunai (Laci)
                        </span>
                        <div className="text-base sm:text-xl font-black text-emerald-950 mt-0.5">
                          Rp {cashTotal.toLocaleString("id-ID")}
                        </div>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 text-xs font-black rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-300 shrink-0">
                      {cashCount} Struk
                    </span>
                  </div>
                );
              })()}

              {/* QRIS Merchant */}
              {(() => {
                const qrisData = reportData?.paymentMethods.find((p) => (p.method || "").toUpperCase() === "QRIS");
                const qrisTotal = qrisData?.total || 0;
                const qrisCount =
                  qrisData?.count ??
                  (reportData?.transactions.filter((t) => (t.paymentMethod || "").toUpperCase() === "QRIS" && t.status !== "VOIDED").length ?? 0);
                return (
                  <div className="bg-indigo-50/70 border-2 border-indigo-200 p-3.5 sm:p-4 rounded-2xl flex items-center justify-between shadow-xs">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-black shadow-xs shrink-0">
                        <QrCode className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-[10px] font-extrabold text-indigo-800 uppercase tracking-wider block">
                          Penerimaan QRIS Digital
                        </span>
                        <div className="text-base sm:text-xl font-black text-indigo-950 mt-0.5">
                          Rp {qrisTotal.toLocaleString("id-ID")}
                        </div>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 text-xs font-black rounded-lg bg-indigo-100 text-indigo-800 border border-indigo-300 shrink-0">
                      {qrisCount} Struk
                    </span>
                  </div>
                );
              })()}

              {/* Transfer Bank */}
              {(() => {
                const tfData = reportData?.paymentMethods.find((p) => (p.method || "").toUpperCase() === "TRANSFER");
                const tfTotal = tfData?.total || 0;
                const tfCount =
                  tfData?.count ??
                  (reportData?.transactions.filter((t) => (t.paymentMethod || "").toUpperCase() === "TRANSFER" && t.status !== "VOIDED").length ?? 0);
                return (
                  <div className="bg-blue-50/70 border-2 border-blue-200 p-3.5 sm:p-4 rounded-2xl flex items-center justify-between shadow-xs">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center font-black shadow-xs shrink-0">
                        <CreditCard className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-[10px] font-extrabold text-blue-800 uppercase tracking-wider block">
                          Transfer Rekening Bank
                        </span>
                        <div className="text-base sm:text-xl font-black text-blue-950 mt-0.5">
                          Rp {tfTotal.toLocaleString("id-ID")}
                        </div>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 text-xs font-black rounded-lg bg-blue-100 text-blue-800 border border-blue-300 shrink-0">
                      {tfCount} Struk
                    </span>
                  </div>
                );
              })()}
            </div>

            {/* DUA GRAFIK MODERN: Composed Bar + Area Chart & Donut Chart Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Grafik Batang & Tren Laba Penjualan (8 Kolom) */}
              <div className="lg:col-span-8 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-extrabold text-slate-900 text-base">
                      Grafik Penjualan Ritel & Margin Laba
                    </h3>
                    <p className="text-xs text-slate-500 font-medium">
                      Perbandingan Omzet (Bar Chart) dan Keuntungan Bersih (Smooth Curve Line)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-slate-500 font-semibold bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200 sm:hidden">
                      👉 Geser grafik
                    </span>
                    <span className="text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 px-3 py-1 rounded-full font-bold">
                      Recharts Analytics
                    </span>
                  </div>
                </div>

                <div className="w-full overflow-x-auto pb-2 scrollbar-thin">
                  <div className="h-80 min-w-[540px] sm:min-w-full pt-2">
                    {reportLoading ? (
                      <div className="h-full flex items-center justify-center text-slate-500 text-sm font-bold">
                        Memuat grafik analitik...
                      </div>
                    ) : !reportData || reportData.chartTrend.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-slate-400 text-sm font-medium">
                        Belum ada data transaksi pada rentang tanggal ini.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={reportData.chartTrend} margin={{ top: 10, right: 10, left: -10, bottom: 25 }}>
                          <defs>
                            <linearGradient id="barOmzetGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.9} />
                              <stop offset="100%" stopColor="#1d4ed8" stopOpacity={0.8} />
                            </linearGradient>
                            <linearGradient id="areaLabaGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#10b981" stopOpacity={0.4} />
                              <stop offset="100%" stopColor="#10b981" stopOpacity={0.0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="date" stroke="#64748b" fontSize={11} fontWeight={600} />
                          <YAxis stroke="#64748b" fontSize={11} fontWeight={600} />
                          <Tooltip
                            formatter={(val: unknown) => `Rp ${Number(val).toLocaleString("id-ID")}`}
                            contentStyle={{
                              backgroundColor: "#0f172a",
                              color: "#ffffff",
                              borderRadius: "12px",
                              border: "none",
                              padding: "10px 14px",
                              boxShadow: "0 10px 25px -5px rgba(0,0,0,0.3)",
                            }}
                          />
                          <Legend wrapperStyle={{ paddingTop: "12px", fontWeight: 700 }} />
                          <Bar
                            dataKey="omzet"
                            name="Omzet Total (Rp)"
                            fill="url(#barOmzetGrad)"
                            radius={[6, 6, 0, 0]}
                            maxBarSize={45}
                          />
                          <Area
                            type="monotone"
                            dataKey="laba"
                            name="Laba Kotor"
                            stroke="#059669"
                            strokeWidth={3}
                            fill="url(#areaLabaGrad)"
                          />
                          <Line
                            type="monotone"
                            dataKey="laba"
                            name="Keuntungan Bersih"
                            stroke="#10b981"
                            strokeWidth={3}
                            dot={{ r: 4, fill: "#10b981" }}
                          />
                        </ComposedChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>
              </div>

              {/* Grafik Donut / Pie Kategori Breakdown (4 Kolom) */}
              <div className="lg:col-span-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <PieIcon className="w-4 h-4 text-purple-600" />
                    <h3 className="font-extrabold text-slate-900 text-sm">Porsi Omzet per Kategori</h3>
                  </div>
                  <p className="text-xs text-slate-500 font-medium">Kategori produk penyumbang omzet terbesar</p>
                </div>

                <div className="h-56 w-full flex items-center justify-center my-2">
                  {!reportData || reportData.categoryBreakdown.length === 0 ? (
                    <div className="text-xs text-slate-400 text-center font-medium">Belum ada penjualan.</div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={reportData.categoryBreakdown}
                          dataKey="revenue"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={50}
                          outerRadius={80}
                          paddingAngle={3}
                        >
                          {reportData.categoryBreakdown.map((_, index) => (
                            <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(val: unknown) => `Rp ${Number(val).toLocaleString("id-ID")}`} />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </div>

                {/* Legend Kategori */}
                <div className="space-y-1.5 pt-2 border-t border-slate-100 max-h-32 overflow-y-auto pr-1">
                  {reportData?.categoryBreakdown.map((cat, i) => (
                    <div key={i} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }}
                        />
                        <span className="font-semibold text-slate-700 truncate">{cat.name}</span>
                      </div>
                      <span className="font-bold text-slate-900 shrink-0">
                        Rp {cat.revenue.toLocaleString("id-ID")}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Produk Terlaris (Best Seller) & Riwayat Transaksi */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Produk Terlaris (5 Kolom) */}
              <div className="lg:col-span-5 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h3 className="font-extrabold text-slate-900 text-sm">Produk Terlaris (Best Seller)</h3>
                  <span className="text-xs text-slate-500 font-semibold">Paling banyak terjual</span>
                </div>

                <div className="divide-y divide-slate-100 flex-1 max-h-[380px] overflow-y-auto mt-2 pr-1.5">
                  {!reportData || reportData.bestSellers.length === 0 ? (
                    <div className="p-8 text-center text-slate-400 text-xs font-medium">Belum ada data barang terjual.</div>
                  ) : (
                    reportData.bestSellers.map((item, idx) => (
                      <div key={idx} className="py-3 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black ${
                              idx === 0
                                ? "bg-amber-100 text-amber-800 border border-amber-300"
                                : idx === 1
                                ? "bg-slate-200 text-slate-700"
                                : idx === 2
                                ? "bg-amber-50 text-amber-700 border border-amber-200"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <div>
                            <div className="font-bold text-xs text-slate-900">{item.name}</div>
                            <div className="text-[11px] text-slate-500 font-medium">
                              Total Nilai: Rp {item.totalSales.toLocaleString("id-ID")}
                            </div>
                          </div>
                        </div>
                        <span className="px-2.5 py-1 bg-blue-50 text-blue-700 font-extrabold rounded-lg text-xs border border-blue-200">
                          {item.qty} pcs
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Rincian Transaksi Terakhir (7 Kolom) */}
              <div className="lg:col-span-7 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col">
                {(() => {
                  const filteredTransactions = (reportData?.transactions || []).filter((tx) => {
                    if (paymentFilter === "ALL") return true;
                    return (tx.paymentMethod || "").toUpperCase() === paymentFilter;
                  });

                  return (
                    <>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
                        <div className="flex items-center gap-2">
                          <h3 className="font-extrabold text-slate-900 text-sm">Daftar Transaksi Kasir</h3>
                          <span className="text-xs text-slate-500 font-semibold">
                            ({filteredTransactions.length} dari {reportData?.transactions.length || 0} transaksi)
                          </span>
                        </div>

                        {/* Filter Tab Cepat Metode Pembayaran */}
                        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                          {[
                            { id: "ALL", label: "Semua" },
                            { id: "CASH", label: "💵 Tunai" },
                            { id: "QRIS", label: "📱 QRIS" },
                            { id: "TRANSFER", label: "🏦 Transfer" },
                          ].map((f) => {
                            const isActive = paymentFilter === f.id;
                            return (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => setPaymentFilter(f.id as "ALL" | "CASH" | "QRIS" | "TRANSFER")}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                                  isActive
                                    ? "bg-slate-900 text-white shadow-2xs"
                                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                }`}
                              >
                                {f.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="overflow-x-auto max-h-[380px] overflow-y-auto flex-1 mt-2 rounded-xl border border-slate-200 relative shadow-2xs">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-100 text-slate-800 uppercase font-extrabold sticky top-0 z-10 shadow-xs border-b border-slate-200">
                            <tr>
                              <th className="py-2.5 px-3 whitespace-nowrap bg-slate-100">Invoice</th>
                              <th className="py-2.5 px-3 whitespace-nowrap bg-slate-100">Waktu</th>
                              <th className="py-2.5 px-3 whitespace-nowrap bg-slate-100">Kasir</th>
                              <th className="py-2.5 px-3 whitespace-nowrap bg-slate-100">Metode</th>
                              <th className="py-2.5 px-3 text-right whitespace-nowrap bg-slate-100">Total</th>
                              <th className="py-2.5 px-3 text-right whitespace-nowrap bg-slate-100">Laba</th>
                              <th className="py-2.5 px-3 text-center whitespace-nowrap bg-slate-100">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-medium">
                            {filteredTransactions.length === 0 ? (
                              <tr>
                                <td colSpan={7} className="py-8 text-center text-slate-400 font-medium">
                                  {reportData?.transactions.length === 0
                                    ? "Tidak ada data transaksi."
                                    : "Tidak ada transaksi untuk filter metode pembayaran ini."}
                                </td>
                              </tr>
                            ) : (
                              filteredTransactions.map((tx) => {
                                const isVoided = tx.status === "VOIDED";
                                const method = (tx.paymentMethod || "CASH").toUpperCase();

                                return (
                                  <tr key={tx.id} className={`hover:bg-slate-50 transition ${isVoided ? "bg-rose-50/50" : ""}`}>
                                    <td className="py-2.5 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                                      <div className="flex items-center gap-1.5">
                                        <span className={isVoided ? "line-through text-slate-400" : ""}>{tx.invoiceNumber}</span>
                                        {isVoided && (
                                          <span className="px-1.5 py-0.2 text-[9px] font-black bg-rose-100 text-rose-700 rounded border border-rose-200" title={tx.voidReason || "Dibatalkan"}>
                                            VOID
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                                      {new Date(tx.createdAt).toLocaleDateString("id-ID", {
                                        day: "2-digit",
                                        month: "short",
                                      })}{" "}
                                      {new Date(tx.createdAt).toLocaleTimeString("id-ID", {
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })}
                                    </td>
                                    <td className="py-2.5 px-3 text-slate-800 font-semibold whitespace-nowrap">{tx.cashier.name}</td>
                                    
                                    {/* Kolom Metode Bayar */}
                                    <td className="py-2.5 px-3 whitespace-nowrap">
                                      {method === "QRIS" ? (
                                        <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-black rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200">
                                          📱 QRIS
                                        </span>
                                      ) : method === "TRANSFER" ? (
                                        <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-black rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                                          🏦 Transfer
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-black rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                                          💵 Tunai
                                        </span>
                                      )}
                                    </td>

                                    <td className="py-2.5 px-3 text-right font-black whitespace-nowrap">
                                      {isVoided ? (
                                        <span className="line-through text-slate-400">Rp {tx.totalAmount.toLocaleString("id-ID")}</span>
                                      ) : (
                                        <span className="text-slate-900">Rp {tx.totalAmount.toLocaleString("id-ID")}</span>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-bold whitespace-nowrap">
                                      {isVoided ? (
                                        <span className="line-through text-slate-400">Rp 0</span>
                                      ) : (() => {
                                        const profit = tx.totalAmount - tx.totalCost;
                                        if (profit > 0) {
                                          return <span className="text-emerald-700 font-bold">+Rp {profit.toLocaleString("id-ID")}</span>;
                                        } else if (profit < 0) {
                                          return <span className="text-rose-600 font-black">-Rp {Math.abs(profit).toLocaleString("id-ID")}</span>;
                                        }
                                        return <span className="text-slate-500 font-medium">Rp 0</span>;
                                      })()}
                                    </td>
                                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                      {isVoided ? (
                                        <span className="text-[10px] text-rose-600 font-bold italic" title={tx.voidReason || "Dibatalkan"}>
                                          {tx.voidReason ? (tx.voidReason.length > 15 ? tx.voidReason.slice(0, 15) + "..." : tx.voidReason) : "Dibatalkan"}
                                        </span>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setVoidingTx({
                                              id: tx.id,
                                              invoiceNumber: tx.invoiceNumber,
                                              totalAmount: tx.totalAmount,
                                            });
                                            setVoidReasonInput("");
                                          }}
                                          className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 hover:text-rose-800 rounded-lg text-[11px] font-bold border border-rose-200 transition"
                                        >
                                          Batal (Void)
                                        </button>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB: BUKU PENGELUARAN & BELANJA TOKO                                     */}
        {/* ========================================================================= */}
        {activeTab === "expenses" && <ExpenseManagerTab />}

        {/* ========================================================================= */}
        {/* TAB: PAKET BUNDLING PROMO & BARCODE FISIK                                */}
        {/* ========================================================================= */}
        {activeTab === "bundles" && <BundleManagerTab />}

        {/* ========================================================================= */}
        {/* TAB: PENGATURAN PROFIL TOKO & QRIS DINAMIS                               */}
        {/* ========================================================================= */}
        {activeTab === "settings" && <StoreSettingsTab />}

        {/* ========================================================================= */}
        {/* TAB 3: KELOLA KARYAWAN & ROLE PENGGUNA (USER RBAC MANAGEMENT)            */}
        {/* ========================================================================= */}
        {activeTab === "users" && (
          <div className="space-y-4 sm:space-y-6">
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
              <div>
                <h2 className="font-extrabold text-slate-900 text-base sm:text-lg">Kelola Akun Karyawan & Hak Akses</h2>
                <p className="text-xs text-slate-500 font-medium">
                  Atur hak akses kasir penjualan vs pemilik toko (Owner Admin), reset password, dan pantau aktivitas
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowAddUserModal(true)}
                className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-bold rounded-xl transition shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Karyawan / Admin Baru</span>
              </button>
            </div>

            {/* Tabel Daftar Pengguna */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto max-h-[460px] overflow-y-auto relative rounded-xl">
                {usersLoading ? (
                  <div className="p-10 text-center text-slate-600 font-bold text-sm">Memuat data pengguna...</div>
                ) : users.length === 0 ? (
                  <div className="p-10 text-center text-slate-400 text-sm">Belum ada user.</div>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-100 text-slate-800 font-extrabold uppercase tracking-wider sticky top-0 z-10 shadow-xs border-b border-slate-200">
                      <tr>
                        <th className="py-3.5 px-4 whitespace-nowrap bg-slate-100 min-w-[180px]">Nama Lengkap</th>
                        <th className="py-3.5 px-4 whitespace-nowrap bg-slate-100 min-w-[140px]">Username Login</th>
                        <th className="py-3.5 px-4 text-center whitespace-nowrap bg-slate-100 min-w-[140px]">Peran (Role)</th>
                        <th className="py-3.5 px-4 text-center whitespace-nowrap bg-slate-100 min-w-[140px]">Total Transaksi Dilayani</th>
                        <th className="py-3.5 px-4 whitespace-nowrap bg-slate-100 min-w-[130px]">Tanggal Dibuat</th>
                        <th className="py-3.5 px-4 text-center whitespace-nowrap bg-slate-100 min-w-[120px]">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-800 font-medium">
                      {users.map((u) => {
                        const isSelf = currentUser?.id === u.id;
                        return (
                          <tr key={u.id} className="hover:bg-slate-50 transition">
                            <td className="py-3.5 px-4 font-bold text-slate-900 text-sm whitespace-nowrap">
                              {u.name} {isSelf && <span className="text-[10px] text-blue-600 font-bold ml-1">(Anda)</span>}
                            </td>
                            <td className="py-3.5 px-4 font-mono font-bold text-slate-700 whitespace-nowrap">@{u.username}</td>
                            <td className="py-3.5 px-4 text-center whitespace-nowrap">
                              <span
                                className={`px-2.5 py-1 rounded-full font-black text-[11px] border shadow-2xs ${
                                  u.role === "ADMIN"
                                    ? "bg-purple-100 text-purple-900 border-purple-200"
                                    : "bg-blue-100 text-blue-900 border-blue-200"
                                }`}
                              >
                                {u.role === "ADMIN" ? "ADMIN (OWNER)" : "KARYAWAN (KASIR)"}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-center font-bold text-slate-900 whitespace-nowrap">
                              {u._count?.transactions || 0} struk
                            </td>
                            <td className="py-3.5 px-4 text-slate-500 font-medium whitespace-nowrap">
                              {new Date(u.createdAt).toLocaleDateString("id-ID")}
                            </td>
                            <td className="py-3.5 px-4 text-center whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingUser(u);
                                    setEditUserFormData({
                                      name: u.name,
                                      role: u.role,
                                      password: "",
                                    });
                                  }}
                                  className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg text-xs font-bold transition flex items-center gap-1 border border-amber-200"
                                  title="Edit Nama / Password / Role"
                                >
                                  <Edit className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>

                                {!isSelf && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteUser(u)}
                                    className="p-1.5 text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded-lg transition border border-rose-200"
                                    title="Hapus Akun Pengguna"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
              <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 font-semibold flex items-center justify-between">
                <span>Total <b>{users.length}</b> akun terdaftar dalam sistem</span>
                <span>Role-Based Access Control Aktif</span>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: RIWAYAT TUTUP SHIFT KASIR (Z-REPORT) */}
        {activeTab === "shifts" && (() => {
          const closedShifts = shifts.filter((s) => s.status === "CLOSED" || s.closingCash != null);
          const accurateShiftCount = closedShifts.filter((s) => {
            const expected = (s.openingFloat || 0) + (s.totalCashSales || 0);
            const actual = s.closingCash ?? expected;
            return actual - expected === 0;
          }).length;
          const shiftAccuracyPct = closedShifts.length > 0 ? Math.round((accurateShiftCount / closedShifts.length) * 100) : 100;

          const totalShiftDiscrepancy = closedShifts.reduce((acc, s) => {
            const expected = (s.openingFloat || 0) + (s.totalCashSales || 0);
            const actual = s.closingCash ?? expected;
            return acc + (actual - expected);
          }, 0);

          const topShift = [...closedShifts].sort(
            (a, b) => ((b.totalCashSales || 0) + (b.totalQrisSales || 0)) - ((a.totalCashSales || 0) + (a.totalQrisSales || 0))
          )[0];

          // Data & Metrik untuk Analisis Visual Shift (Tremor / Stripe Modern Analytics)
          const totalCashAllShifts = shifts.reduce((sum, s) => sum + (s.totalCashSales || 0), 0);
          const totalQrisAllShifts = shifts.reduce((sum, s) => sum + (s.totalQrisSales || 0), 0);
          const totalSalesAllShifts = totalCashAllShifts + totalQrisAllShifts;
          const cashPct = totalSalesAllShifts > 0 ? Math.round((totalCashAllShifts / totalSalesAllShifts) * 100) : 0;
          const qrisPct = totalSalesAllShifts > 0 ? 100 - cashPct : 0;

          // Data untuk Grafik Recharts Composed Chart (10 sesi terakhir)
          const shiftChartData = [...shifts]
            .slice(0, 10)
            .reverse()
            .map((s) => {
              const dateStr = new Date(s.openedAt).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
              const shiftTag = s.shiftType === "SHIFT_1" ? "Pagi" : s.shiftType === "SHIFT_2" ? "Siang" : "Full";
              const firstName = s.cashierName.split(" ")[0] || s.cashierName;
              const expected = (s.openingFloat || 0) + (s.totalCashSales || 0);
              const actual = s.closingCash ?? expected;
              const diff = actual - expected;

              return {
                label: `${firstName} • ${dateStr} (${shiftTag})`,
                cashier: s.cashierName,
                date: dateStr,
                shiftTag,
                tunai: s.totalCashSales || 0,
                qris: s.totalQrisSales || 0,
                total: (s.totalCashSales || 0) + (s.totalQrisSales || 0),
                diff,
                status: s.status,
              };
            });

          const shiftPaymentDonut = [
            { name: "Uang Tunai", value: totalCashAllShifts, color: "#10b981" },
            { name: "QRIS Dinamis", value: totalQrisAllShifts, color: "#6366f1" },
          ];

          return (
            <div className="space-y-5">
              <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-extrabold text-base text-slate-900 flex items-center gap-2">
                    <Coins className="w-5 h-5 text-amber-600" />
                    Rekap Tutup Kasir &amp; Laci Uang (Shift)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Audit pencocokan uang tunai fisik laci kasir vs omzet penjualan sistem (Laporan Z-Report)
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowResetDemoModal(true)}
                    className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-700 text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
                    title="Bersihkan data transaksi & shift demo kasir"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Reset Data Percobaan</span>
                  </button>
                  <button
                    type="button"
                    onClick={fetchShifts}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Muat Ulang Shift</span>
                  </button>
                </div>
              </div>

              {/* 3 KPI Summary Cards Audit Shift */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* Card 1: Akurasi Kasir */}
                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 border border-emerald-100">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-500">Akurasi Setoran Fisik Kasir</div>
                    <div className="text-xl font-black text-slate-900 mt-0.5">{shiftAccuracyPct}% Sesuai Audit</div>
                    <div className="text-[11px] text-slate-500 font-medium">
                      {accurateShiftCount} dari {closedShifts.length} shift pas tanpa selisih
                    </div>
                  </div>
                </div>

                {/* Card 2: Akumulasi Selisih Kasir */}
                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-4">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border ${
                    totalShiftDiscrepancy === 0
                      ? "bg-emerald-50 text-emerald-600 border-emerald-100"
                      : totalShiftDiscrepancy > 0
                      ? "bg-blue-50 text-blue-600 border-blue-100"
                      : "bg-rose-50 text-rose-600 border-rose-100"
                  }`}>
                    <Coins className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-500">Akumulasi Selisih Laci Uang</div>
                    <div className={`text-xl font-black mt-0.5 ${
                      totalShiftDiscrepancy === 0
                        ? "text-slate-900"
                        : totalShiftDiscrepancy > 0
                        ? "text-blue-700"
                        : "text-rose-700"
                    }`}>
                      {totalShiftDiscrepancy === 0
                        ? "Rp 0 (Seimbang)"
                        : totalShiftDiscrepancy > 0
                        ? `+Rp ${totalShiftDiscrepancy.toLocaleString("id-ID")}`
                        : `-Rp ${Math.abs(totalShiftDiscrepancy).toLocaleString("id-ID")}`}
                    </div>
                    <div className="text-[11px] text-slate-500 font-medium">
                      {totalShiftDiscrepancy < 0 ? "⚠️ Terdapat selisih minus kasir" : totalShiftDiscrepancy > 0 ? "Surplus kelebihan uang laci" : "Semua pembukuan kasir seimbang"}
                    </div>
                  </div>
                </div>

                {/* Card 3: Shift Terproduktif */}
                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 border border-amber-100">
                    <TrendingUp className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-500">Shift Terproduktif / Rekor Omzet</div>
                    <div className="text-xl font-black text-slate-900 mt-0.5">
                      {topShift ? `Rp ${((topShift.totalCashSales || 0) + (topShift.totalQrisSales || 0)).toLocaleString("id-ID")}` : "Rp 0"}
                    </div>
                    <div className="text-[11px] text-slate-500 font-medium truncate max-w-[220px]">
                      {topShift ? `${topShift.cashierName} (${topShift.shiftType === "SHIFT_1" ? "Shift Pagi" : topShift.shiftType === "SHIFT_2" ? "Shift Siang" : "Full Day"})` : "Belum ada riwayat shift"}
                    </div>
                  </div>
                </div>
              </div>

              {/* COMMAND CENTER ANALITIK SHIFT: Composed Bar & Area Chart (8 Kolom) + Donut Breakdown (4 Kolom) */}
              {shiftChartData.length > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* Grafik Utama (8 Kolom): Composed Tunai vs QRIS + Kurva Tren */}
                  <div className="lg:col-span-8 bg-white p-5 rounded-3xl border border-slate-200 shadow-xs flex flex-col justify-between">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                        <div>
                          <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                            <BarChart3 className="w-4 h-4 text-emerald-600" />
                            Performa Setoran Kasir per Shift
                          </h4>
                          <p className="text-[11px] text-slate-500">
                            Perbandingan penerimaan Tunai Laci vs QRIS Dinamis &amp; kurva tren omzet
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                          <span className="text-[10px] text-slate-500 font-semibold bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200 sm:hidden flex items-center gap-1">
                            👉 Geser grafik ke samping
                          </span>
                          <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 rounded-lg border border-emerald-200 flex items-center gap-1.5 shadow-2xs">
                            <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block" />
                            Tunai: Rp {totalCashAllShifts.toLocaleString("id-ID")}
                          </span>
                          <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-lg border border-indigo-200 flex items-center gap-1.5 shadow-2xs">
                            <span className="w-2 h-2 rounded-full bg-indigo-600 inline-block" />
                            QRIS: Rp {totalQrisAllShifts.toLocaleString("id-ID")}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="w-full overflow-x-auto pb-2 scrollbar-thin">
                      <div className="h-80 min-w-[560px] sm:min-w-full pt-3">
                        <ResponsiveContainer width="100%" height="100%">
                          <ComposedChart data={shiftChartData} margin={{ top: 15, right: 15, left: -5, bottom: 25 }}>
                            <defs>
                              <linearGradient id="shiftCashGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#10b981" stopOpacity={0.95} />
                                <stop offset="100%" stopColor="#059669" stopOpacity={0.8} />
                              </linearGradient>
                              <linearGradient id="shiftQrisGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#818cf8" stopOpacity={0.95} />
                                <stop offset="100%" stopColor="#4f46e5" stopOpacity={0.8} />
                              </linearGradient>
                              <linearGradient id="shiftTrendArea" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#0ea5e9" stopOpacity={0.2} />
                                <stop offset="100%" stopColor="#0ea5e9" stopOpacity={0.0} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                            <XAxis
                              dataKey="label"
                              tick={({ x, y, payload }: any) => {
                                const item = shiftChartData[payload?.index];
                                if (!item) return null;
                                return (
                                  <g transform={`translate(${x},${y})`}>
                                    <text x={0} y={14} textAnchor="middle" fill="#1e293b" fontSize={10} fontWeight={800}>
                                      {item.date}
                                    </text>
                                    <text x={0} y={27} textAnchor="middle" fill="#64748b" fontSize={9} fontWeight={600}>
                                      {item.cashier.split(" ")[0]} ({item.shiftTag})
                                    </text>
                                  </g>
                                );
                              }}
                              tickLine={false}
                              axisLine={{ stroke: "#e2e8f0" }}
                              height={38}
                              interval={0}
                            />
                            <YAxis
                              stroke="#64748b"
                              fontSize={10}
                              fontWeight={600}
                              tickLine={false}
                              axisLine={false}
                              tickFormatter={(v) => `Rp ${(v / 1000).toLocaleString("id-ID")}k`}
                            />
                          <Tooltip
                            content={({ active, payload }: any) => {
                              if (active && payload && payload.length) {
                                const d = payload[0].payload;
                                return (
                                  <div className="bg-slate-900/95 text-white p-3.5 rounded-2xl shadow-2xl border border-slate-700/80 text-xs backdrop-blur-md space-y-2 min-w-[210px]">
                                    <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                                      <span className="font-extrabold text-slate-100">{d.cashier}</span>
                                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300">
                                        {d.shiftTag}
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-slate-400 font-medium">Tanggal: {d.date}</div>
                                    <div className="space-y-1.5 pt-1">
                                      <div className="flex justify-between items-center text-emerald-400 font-bold">
                                        <span className="flex items-center gap-1.5">
                                          <span className="w-2 h-2 rounded-full bg-emerald-400" /> Tunai:
                                        </span>
                                        <span>Rp {Number(d.tunai).toLocaleString("id-ID")}</span>
                                      </div>
                                      <div className="flex justify-between items-center text-indigo-400 font-bold">
                                        <span className="flex items-center gap-1.5">
                                          <span className="w-2 h-2 rounded-full bg-indigo-400" /> QRIS:
                                        </span>
                                        <span>Rp {Number(d.qris).toLocaleString("id-ID")}</span>
                                      </div>
                                      <div className="flex justify-between items-center text-sky-300 font-black pt-1.5 border-t border-slate-800 text-[13px]">
                                        <span>Total Omzet:</span>
                                        <span>Rp {Number(d.total).toLocaleString("id-ID")}</span>
                                      </div>
                                    </div>
                                  </div>
                                );
                              }
                              return null;
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="total"
                            fill="url(#shiftTrendArea)"
                            stroke="none"
                          />
                          <Bar
                            dataKey="tunai"
                            name="Penjualan Tunai"
                            fill="url(#shiftCashGrad)"
                            radius={[6, 6, 0, 0]}
                            maxBarSize={32}
                          />
                          <Bar
                            dataKey="qris"
                            name="Penjualan QRIS"
                            fill="url(#shiftQrisGrad)"
                            radius={[6, 6, 0, 0]}
                            maxBarSize={32}
                          />
                          <Line
                            type="monotone"
                            dataKey="total"
                            name="Total Omzet"
                            stroke="#0284c7"
                            strokeWidth={2.5}
                            dot={{ r: 4, fill: "#0284c7", stroke: "#ffffff", strokeWidth: 2 }}
                            activeDot={{ r: 6, fill: "#0284c7", stroke: "#ffffff", strokeWidth: 2 }}
                          />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                  {/* Donut Chart (4 Kolom): Rasio Pembayaran Tunai vs QRIS */}
                  <div className="lg:col-span-4 bg-white p-5 rounded-3xl border border-slate-200 shadow-xs flex flex-col justify-between">
                    <div>
                      <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                        <PieIcon className="w-4 h-4 text-indigo-600" />
                        Rasio Setoran Kasir
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Proporsi uang fisik laci kasir vs pembayaran QRIS digital
                      </p>
                    </div>

                    <div className="h-44 w-full relative flex items-center justify-center my-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={shiftPaymentDonut}
                            innerRadius={48}
                            outerRadius={68}
                            paddingAngle={4}
                            dataKey="value"
                          >
                            {shiftPaymentDonut.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(val: unknown) => `Rp ${Number(val).toLocaleString("id-ID")}`}
                            contentStyle={{
                              backgroundColor: "#0f172a",
                              borderRadius: "12px",
                              border: "none",
                              color: "#fff",
                              fontSize: "12px",
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      {/* Center Stat Badge */}
                      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                        <span className="text-xl font-black text-slate-900">{cashPct}%</span>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Tunai Laci</span>
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-slate-100 text-xs">
                      <div>
                        <div className="flex justify-between items-center font-bold mb-1">
                          <span className="flex items-center gap-1.5 text-emerald-800">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Tunai Fisik Laci
                          </span>
                          <span className="text-slate-900 font-black">
                            Rp {totalCashAllShifts.toLocaleString("id-ID")} ({cashPct}%)
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                          <div className="bg-emerald-500 h-1.5 rounded-full transition-all duration-500" style={{ width: `${cashPct}%` }} />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between items-center font-bold mb-1">
                          <span className="flex items-center gap-1.5 text-indigo-800">
                            <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> QRIS Dinamis
                          </span>
                          <span className="text-slate-900 font-black">
                            Rp {totalQrisAllShifts.toLocaleString("id-ID")} ({qrisPct}%)
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                          <div className="bg-indigo-500 h-1.5 rounded-full transition-all duration-500" style={{ width: `${qrisPct}%` }} />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  {shiftsLoading ? (
                    <div className="py-16 text-center text-xs text-slate-400">Memuat riwayat shift kasir...</div>
                ) : shifts.length === 0 ? (
                  <div className="py-16 text-center text-slate-400 text-xs">
                    Belum ada riwayat shift yang tersimpan.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-black uppercase tracking-wider text-slate-600">
                        <th className="py-3 px-4">Waktu Buka / Tutup</th>
                        <th className="py-3 px-4">Kasir</th>
                        <th className="py-3 px-4">Shift</th>
                        <th className="py-3 px-4 text-right">Modal Awal</th>
                        <th className="py-3 px-4 text-right">Penjualan Tunai</th>
                        <th className="py-3 px-4 text-right">Penjualan QRIS</th>
                        <th className="py-3 px-4 text-right">Uang Fisik Laci</th>
                        <th className="py-3 px-4 text-center">Selisih</th>
                        <th className="py-3 px-4 text-center">Status</th>
                        <th className="py-3 px-4 text-center">Aksi / Cetak</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {shifts.map((s) => {
                        const expected = (s.openingFloat || 0) + (s.totalCashSales || 0);
                        const actual = s.closingCash ?? expected;
                        const diff = actual - expected;
                        const isClosed = s.status === "CLOSED";

                        return (
                          <tr key={s.id} className="hover:bg-slate-50/60 transition">
                            <td className="py-3 px-4">
                              <div className="font-bold text-slate-900">
                                {new Date(s.openedAt).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {new Date(s.openedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}
                                {s.closedAt && ` – ${new Date(s.closedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`}
                              </div>
                            </td>

                            <td className="py-3 px-4 font-bold text-slate-800">
                              {s.cashierName}
                            </td>

                            <td className="py-3 px-4">
                              <span className="font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-lg text-[11px]">
                                {s.shiftType === "SHIFT_1"
                                  ? "Shift 1 (Pagi)"
                                  : s.shiftType === "SHIFT_2"
                                  ? "Shift 2 (Siang)"
                                  : "Full Day"}
                              </span>
                            </td>

                            <td className="py-3 px-4 text-right font-medium text-slate-700">
                              Rp {s.openingFloat.toLocaleString("id-ID")}
                            </td>

                            <td className="py-3 px-4 text-right font-black text-emerald-700">
                              Rp {s.totalCashSales.toLocaleString("id-ID")}
                            </td>

                            <td className="py-3 px-4 text-right font-bold text-indigo-700">
                              Rp {s.totalQrisSales.toLocaleString("id-ID")}
                            </td>

                            <td className="py-3 px-4 text-right font-black text-slate-900">
                              {s.closingCash != null ? `Rp ${s.closingCash.toLocaleString("id-ID")}` : "–"}
                            </td>

                            <td className="py-3 px-4 text-center">
                              {s.closingCash == null ? (
                                <span className="text-[10px] text-slate-400 font-semibold">Sedang Aktif</span>
                              ) : diff === 0 ? (
                                <span className="text-[10px] font-black text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                                  PAS (Rp 0)
                                </span>
                              ) : diff > 0 ? (
                                <span className="text-[10px] font-black text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                                  +Rp {diff.toLocaleString("id-ID")}
                                </span>
                              ) : (
                                <span className="text-[10px] font-black text-rose-800 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                                  -Rp {Math.abs(diff).toLocaleString("id-ID")}
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-4 text-center">
                              <span
                                className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                                  isClosed
                                    ? "bg-slate-100 text-slate-700"
                                    : "bg-emerald-100 text-emerald-800 animate-pulse"
                                }`}
                              >
                                {isClosed ? "DITUTUP" : "AKTIF"}
                              </span>
                            </td>

                            <td className="py-3 px-4 text-center">
                              <div className="inline-flex items-center justify-center gap-1.5">
                                {isClosed ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      printShiftZReport({
                                        id: s.id,
                                        cashierName: s.cashierName,
                                        shiftType: s.shiftType,
                                        openedAt: s.openedAt,
                                        closedAt: s.closedAt || new Date().toISOString(),
                                        openingFloat: s.openingFloat,
                                        totalCashSales: s.totalCashSales,
                                        totalQrisSales: s.totalQrisSales,
                                        totalTransactions: s.totalTransactions,
                                        expectedCash: expected,
                                        closingCash: s.closingCash || 0,
                                        discrepancy: diff,
                                        notes: s.notes,
                                      })
                                    }
                                    className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition"
                                    title="Cetak Ulang Struk Rekap Shift (Z-Report)"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                  </button>
                                ) : (
                                  <span className="text-slate-300 text-xs">–</span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteShift(s.id)}
                                  className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg transition border border-rose-200"
                                  title="Hapus Rekap Shift Ini"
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
                )}
              </div>
            </div>
          </div>
        );
      })()}
      </div>

      {/* ========================================================================= */}
      {/* MODAL 1: TAMBAH MASTER BARANG BARU (DENGAN INPUT KONTRAS TEGAS)            */}
      {/* ========================================================================= */}
      {showAddModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-2 sm:p-4">
          <div className="bg-white w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-slate-900 text-white p-4 sm:p-5 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-extrabold text-base sm:text-lg">Tambah Master Barang Baru</h3>
                <p className="text-xs text-slate-300">Input informasi produk & auto-generate barcode toko</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitNewProduct} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* BARCODE FISIK KEMASAN / PABRIK (INBOUND SCANNER) */}
                <div className="md:col-span-2 p-3.5 bg-slate-50 border-2 border-slate-200 rounded-2xl">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <label className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <ScanBarcode className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Barcode Kemasan Fisik (Pabrik / Bawaan) *</span>
                    </label>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowAddCameraScanner(true)}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-[11px] font-black rounded-lg flex items-center gap-1 shadow-2xs transition cursor-pointer"
                        title="Scan Barcode Kemasan Menggunakan Kamera HP / Webcam"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>Scan Kamera</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleGenerateAutoBarcode}
                        className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 text-[11px] font-bold rounded-lg flex items-center gap-1 transition cursor-pointer"
                        title="Jika barang tidak memiliki barcode dari pabrik, buatkan barcode otomatis"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Buat Otomatis</span>
                      </button>
                    </div>
                  </div>

                  <div className="relative">
                    <input
                      type="text"
                      required
                      autoFocus
                      placeholder="Arahkan scanner tembak ke kemasan barang atau ketik di sini..."
                      value={formData.barcode}
                      onChange={(e) => handleBarcodeScanOrChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          const nameInput = document.getElementById("new-product-name-input");
                          nameInput?.focus();
                        }
                      }}
                      className="w-full px-3.5 py-2.5 text-base font-mono font-black text-slate-900 bg-white border-2 border-slate-300 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100 rounded-xl focus:outline-none transition shadow-2xs"
                    />
                  </div>

                  {/* Status Banner: Barang Baru vs Barang Sudah Terdaftar */}
                  {duplicateProductFound ? (
                    <div className="mt-2.5 p-3.5 bg-amber-50 border-2 border-amber-300 rounded-xl text-xs animate-in fade-in">
                      <div className="flex items-center gap-1.5 text-amber-950 font-black text-xs">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Barang dengan Barcode Ini Sudah Terdaftar!</span>
                      </div>
                      <p className="text-slate-900 font-extrabold text-sm mt-1">
                        "{duplicateProductFound.name}"
                      </p>
                      <div className="text-[11px] text-slate-600 mt-0.5">
                        Sisa Stok Saat Ini: <strong className="text-slate-900">{duplicateProductFound.stock} pcs</strong> • Harga Jual: <strong className="text-emerald-700">Rp {duplicateProductFound.sellingPrice.toLocaleString("id-ID")}</strong>
                      </div>

                      {/* Quick Restock Action Bar */}
                      <div className="mt-2.5 pt-2.5 border-t border-amber-200/90 flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-bold text-slate-700">Tambah Stok Masuk:</span>
                        <input
                          type="number"
                          min={1}
                          value={quickRestockQty}
                          onChange={(e) => setQuickRestockQty(Math.max(1, parseInt(e.target.value) || 1))}
                          className="w-20 px-2 py-1 text-xs font-black bg-white border border-amber-300 rounded-lg text-slate-900 focus:outline-none focus:border-amber-600"
                        />
                        <button
                          type="button"
                          disabled={isRestockingQuick}
                          onClick={() => handleExecuteQuickRestock(duplicateProductFound.id, quickRestockQty)}
                          className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white font-black text-xs rounded-lg transition active:scale-95 disabled:opacity-50 cursor-pointer shadow-2xs"
                        >
                          {isRestockingQuick ? "Menyimpan..." : `+ Tambah ${quickRestockQty} ke Stok`}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowAddModal(false);
                            handleOpenEditProduct(duplicateProductFound);
                          }}
                          className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs rounded-lg transition cursor-pointer"
                        >
                          Edit Produk Lengkap
                        </button>
                      </div>
                    </div>
                  ) : formData.barcode.trim().length >= 3 ? (
                    <div className="mt-2 flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200 animate-in fade-in">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Barcode baru terdeteksi: <strong className="font-mono">{formData.barcode}</strong> (Kode asli kemasan akan disimpan tanpa diubah)</span>
                    </div>
                  ) : (
                    <p className="text-[10px] text-slate-400 mt-1.5">
                      💡 Tempelkan scanner ke kemasan barang fisik, atau klik <strong>"Buat Otomatis"</strong> jika barang tidak memiliki barcode pabrik.
                    </p>
                  )}
                </div>

                {/* Nama Produk */}
                <div className="md:col-span-2">
                  <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                    Nama Barang / ATK *
                  </label>
                  <input
                    id="new-product-name-input"
                    type="text"
                    required
                    placeholder="Contoh: Pensil 2B Faber-Castell Hijau"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm font-bold text-slate-900 placeholder:text-slate-400 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                  />
                </div>

                {/* Kategori */}
                <div className="md:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block">
                      Kategori *
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowNewCategoryInline((prev) => !prev)}
                      className="text-[11px] font-black text-emerald-700 hover:text-emerald-800 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{showNewCategoryInline ? "Pilih dari Daftar" : "+ Tambah Kategori Baru"}</span>
                    </button>
                  </div>

                  {showNewCategoryInline ? (
                    <div className="p-3 bg-emerald-50/80 border-2 border-emerald-300 rounded-xl space-y-2 animate-in fade-in">
                      <span className="text-[11px] font-bold text-emerald-950 block">
                        Buat Kategori Kustom Baru:
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="Contoh: Lakban &amp; Perekat, Kertas Foto, dll..."
                          placeholder="Contoh: Lakban & Perekat, Kertas Foto, dll..."
                          value={newCategoryName}
                          onChange={(e) => setNewCategoryName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleCreateNewCategory();
                            }
                          }}
                          className="flex-1 px-3 py-2 text-xs font-bold text-slate-900 bg-white border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400"
                        />
                        <button
                          type="button"
                          disabled={isCreatingCategory || !newCategoryName.trim()}
                          onClick={handleCreateNewCategory}
                          className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-black text-xs rounded-lg transition active:scale-95 disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          {isCreatingCategory ? "Menyimpan..." : "Simpan &amp; Pilih"}
                          {isCreatingCategory ? "Menyimpan..." : "Simpan & Pilih"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowNewCategoryInline(false);
                            setNewCategoryName("");
                          }}
                          className="px-2.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs rounded-lg transition shrink-0"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  ) : (
                    <select
                      value={formData.categoryId}
                      onChange={(e) => {
                        if (e.target.value === "__NEW__") {
                          setShowNewCategoryInline(true);
                        } else {
                          setFormData({ ...formData, categoryId: e.target.value });
                        }
                      }}
                      className="w-full px-3.5 py-2.5 text-sm font-bold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                    >
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                      <option value="__NEW__">+ Buat Kategori Baru...</option>
                    </select>
                  )}
                </div>


                {/* 3 PILIHAN MODEL SATUAN PENJUALAN */}
                <div className="md:col-span-2">
                  <label className="text-xs font-black text-slate-800 uppercase tracking-wider block mb-2">
                    Model Satuan Penjualan Barang *
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {/* Mode 1: Hanya Eceran */}
                    <button
                      type="button"
                      onClick={() => {
                        setFormData({
                          ...formData,
                          unitMode: "PCS_ONLY",
                          hasPack: false,
                        });
                        setPreviewLabelUnit("PCS");
                      }}
                      className={`p-3 rounded-2xl border-2 text-left transition relative cursor-pointer ${
                        formData.unitMode === "PCS_ONLY"
                          ? "border-emerald-600 bg-emerald-50/70 shadow-sm ring-1 ring-emerald-500"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-base">🏷️</span>
                        <span className="text-xs font-black text-slate-900">Hanya Eceran (Pcs)</span>
                      </div>
                      <p className="text-[10px] text-slate-500 leading-tight">
                        Dijual satuan per biji (Gunting, Penggaris, Buku, dll)
                      </p>
                    </button>

                    {/* Mode 2: Hanya Grosir */}
                    <button
                      type="button"
                      onClick={() => {
                        const pName = formData.packName || "Pack";
                        setFormData({
                          ...formData,
                          unitMode: "PACK_ONLY",
                          hasPack: true,
                          packQuantity: 1,
                          packName: pName,
                          packPrice: formData.sellingPrice,
                          packBarcode: formData.barcode,
                        });
                        setPreviewLabelUnit("PACK");
                      }}
                      className={`p-3 rounded-2xl border-2 text-left transition relative cursor-pointer ${
                        formData.unitMode === "PACK_ONLY"
                          ? "border-blue-600 bg-blue-50/70 shadow-sm ring-1 ring-blue-500"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-base">📦</span>
                        <span className="text-xs font-black text-slate-900">Hanya Grosir (Pack/Rim)</span>
                      </div>
                      <p className="text-[10px] text-slate-500 leading-tight">
                        Dijual utuh per dus/rim/pack (Kertas HVS, Paperclip Box)
                      </p>
                    </button>

                    {/* Mode 3: Keduanya */}
                    <button
                      type="button"
                      onClick={() => {
                        setFormData({
                          ...formData,
                          unitMode: "BOTH",
                          hasPack: true,
                          packQuantity: formData.packQuantity && formData.packQuantity > 1 ? formData.packQuantity : 10,
                          packName: formData.packName || "Pack",
                          packPrice: formData.packPrice || (formData.sellingPrice * 10),
                          packBarcode: formData.packBarcode || (formData.barcode + "P"),
                        });
                        setPreviewLabelUnit("PCS");
                      }}
                      className={`p-3 rounded-2xl border-2 text-left transition relative cursor-pointer ${
                        formData.unitMode === "BOTH"
                          ? "border-purple-600 bg-purple-50/70 shadow-sm ring-1 ring-purple-500"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-base">🔄</span>
                        <span className="text-xs font-black text-slate-900">Keduanya (Pcs &amp; Pack)</span>
                      </div>
                      <p className="text-[10px] text-slate-500 leading-tight">
                        Bisa eceran &amp; ada diskon grosir per kemasan pack (Pulpen, Tipex)
                      </p>
                    </button>
                  </div>
                </div>

                {/* INPUT FIELD DINAMIS SESUAI MODE */}
                {formData.unitMode === "PACK_ONLY" ? (
                  <>
                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Nama Satuan Kemasan Grosir *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.packName || ""}
                        onChange={(e) => setFormData({ ...formData, packName: e.target.value })}
                        placeholder="Contoh: Pack, Rim, Box, Lusin, Dus"
                        className="w-full px-3.5 py-2.5 text-sm font-bold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Harga Modal / Beli per {formData.packName || "Pack"} (HPP) *
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={formData.costPrice || ""}
                        onChange={(e) => setFormData({ ...formData, costPrice: Number(e.target.value) || 0 })}
                        placeholder="Contoh: 45000"
                        className="w-full px-3.5 py-2.5 text-sm font-extrabold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Harga Jual Pelanggan per {formData.packName || "Pack"} *
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={formData.sellingPrice || ""}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0;
                          setFormData({ ...formData, sellingPrice: val, packPrice: val });
                        }}
                        placeholder="Contoh: 55000"
                        className="w-full px-3.5 py-2.5 text-sm font-extrabold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Stok Awal (Jumlah {formData.packName || "Pack"})
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={formData.stock}
                        onChange={(e) => setFormData({ ...formData, stock: Number(e.target.value) || 0 })}
                        className="w-full px-3.5 py-2.5 text-sm font-extrabold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Batas Alert Stok Menipis ({formData.packName || "Pack"})
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={formData.minStock}
                        onChange={(e) => setFormData({ ...formData, minStock: Number(e.target.value) || 1 })}
                        className="w-full px-3.5 py-2.5 text-sm font-extrabold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Harga Modal / Beli (HPP) per Pcs *
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={formData.costPrice || ""}
                        onChange={(e) => setFormData({ ...formData, costPrice: Number(e.target.value) || 0 })}
                        placeholder="Contoh: 3500"
                        className="w-full px-3.5 py-2.5 text-sm font-extrabold text-slate-900 placeholder:text-slate-400 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Harga Jual Eceran Pelanggan (Rp/Pcs) *
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={formData.sellingPrice || ""}
                        onChange={(e) => setFormData({ ...formData, sellingPrice: Number(e.target.value) || 0 })}
                        placeholder="Contoh: 5000"
                        className="w-full px-3.5 py-2.5 text-sm font-extrabold text-slate-900 placeholder:text-slate-400 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        {formData.unitMode === "BOTH" ? "Total Stok Fisik Gudang (Pcs)" : "Stok Awal (Pcs)"}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={formData.stock}
                        onChange={(e) => setFormData({ ...formData, stock: Number(e.target.value) || 0 })}
                        className="w-full px-3.5 py-2.5 text-sm font-extrabold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Batas Alert Stok Menipis (Pcs)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={formData.minStock}
                        onChange={(e) => setFormData({ ...formData, minStock: Number(e.target.value) || 1 })}
                        className="w-full px-3.5 py-2.5 text-sm font-extrabold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                  </>
                )}

                {/* Multi-Satuan Detail Box Khusus Mode "BOTH" */}
                {formData.unitMode === "BOTH" && (
                  <div className="md:col-span-2 bg-gradient-to-r from-purple-50/70 to-blue-50/70 border border-purple-200 rounded-2xl p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-black text-purple-950 uppercase tracking-wider flex items-center gap-1.5">
                        <span>📦</span> Informasi Kemasan Grosir / Pack
                      </span>
                      <span className="text-[10px] bg-purple-100 text-purple-800 font-extrabold px-2 py-0.5 rounded-full">
                        Multi-Satuan Aktif
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1">Nama Satuan Pack *</label>
                        <input
                          type="text"
                          placeholder="Contoh: Pack, Lusin, Box"
                          value={formData.packName || ""}
                          onChange={(e) => setFormData({ ...formData, packName: e.target.value })}
                          className="w-full px-3 py-2 text-xs font-bold bg-white border border-slate-300 rounded-xl focus:border-purple-600"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1">Isi (Pcs) per Pack *</label>
                        <input
                          type="number"
                          min={2}
                          placeholder="Contoh: 10 atau 12"
                          value={formData.packQuantity || ""}
                          onChange={(e) => setFormData({ ...formData, packQuantity: Number(e.target.value) || 0 })}
                          className="w-full px-3 py-2 text-xs font-bold bg-white border border-slate-300 rounded-xl focus:border-purple-600"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1">Harga per Pack (Rp) *</label>
                        <input
                          type="number"
                          min={0}
                          placeholder="Contoh: 70000"
                          value={formData.packPrice || ""}
                          onChange={(e) => setFormData({ ...formData, packPrice: Number(e.target.value) || 0 })}
                          className="w-full px-3 py-2 text-xs font-black text-purple-800 bg-white border border-slate-300 rounded-xl focus:border-purple-600"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1">
                          Barcode Pack (Dus/Box)
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            placeholder="Scan barcode dus/pack"
                            value={formData.packBarcode || ""}
                            onChange={(e) => setFormData({ ...formData, packBarcode: e.target.value })}
                            className="w-full px-2.5 py-2 text-xs font-mono font-bold bg-white border border-slate-300 rounded-xl"
                          />
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, packBarcode: (formData.barcode || "899") + "P" })}
                            className="px-2 py-1 bg-purple-100 hover:bg-purple-200 text-purple-800 text-[10px] font-bold rounded-lg border border-purple-300 shrink-0"
                            title="Auto-generate Barcode Pack"
                          >
                            Auto
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Barcode Generator Terintegrasi & Toggle Satuan Label */}
              <div className="pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block">
                    Sistem Barcode &amp; Cetak Label
                  </label>
                  {formData.unitMode === "BOTH" && (
                    <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setPreviewLabelUnit("PCS")}
                        className={`px-3 py-1 text-xs font-extrabold rounded-lg transition ${
                          previewLabelUnit === "PCS"
                            ? "bg-emerald-600 text-white shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        🏷️ Label Eceran (Rp {(formData.sellingPrice || 0).toLocaleString("id-ID")})
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewLabelUnit("PACK")}
                        className={`px-3 py-1 text-xs font-extrabold rounded-lg transition ${
                          previewLabelUnit === "PACK"
                            ? "bg-purple-600 text-white shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        📦 Label Grosir / Pack (Rp {(formData.packPrice || 0).toLocaleString("id-ID")})
                      </button>
                    </div>
                  )}
                </div>

                <BarcodeGenerator
                  barcode={
                    formData.unitMode === "PACK_ONLY"
                      ? (formData.packBarcode || formData.barcode)
                      : formData.unitMode === "BOTH" && previewLabelUnit === "PACK"
                      ? (formData.packBarcode || (formData.barcode + "P"))
                      : formData.barcode
                  }
                  productName={
                    formData.unitMode === "PACK_ONLY"
                      ? `${formData.name || "Nama Barang"} (${formData.packName || "Pack"})`
                      : formData.unitMode === "BOTH" && previewLabelUnit === "PACK"
                      ? `${formData.name || "Nama Barang"} (${formData.packName || "Pack"} isi ${formData.packQuantity || 10})`
                      : (formData.name || "Nama Barang Baru")
                  }
                  sellingPrice={
                    formData.unitMode === "PACK_ONLY"
                      ? (formData.sellingPrice || 0)
                      : formData.unitMode === "BOTH" && previewLabelUnit === "PACK"
                      ? (formData.packPrice || 0)
                      : (formData.sellingPrice || 0)
                  }
                  onGenerateRandom={(newCode) => {
                    if (formData.unitMode === "PACK_ONLY") {
                      setFormData((prev) => ({ ...prev, barcode: newCode, packBarcode: newCode }));
                    } else if (formData.unitMode === "BOTH" && previewLabelUnit === "PACK") {
                      setFormData((prev) => ({ ...prev, packBarcode: newCode }));
                    } else {
                      setFormData((prev) => ({ ...prev, barcode: newCode }));
                    }
                  }}
                />
              </div>

              {/* Action Buttons */}
              <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-200 shrink-0 pb-safe">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 rounded-xl transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition shadow-sm"
                >
                  {submitting ? "Menyimpan..." : "Simpan Produk"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: EDIT PRODUK LENGKAP                                              */}
      {/* ========================================================================= */}
      {editingProduct && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-2 sm:p-4">
          <div className="bg-white w-full max-w-xl max-h-[92dvh] flex flex-col rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-amber-600 text-white p-4 sm:p-5 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-extrabold text-base sm:text-lg">Edit Master Barang</h3>
                <p className="text-xs text-amber-100">Perbarui nama, kategori, harga, atau stok barang</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="text-amber-100 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateProduct} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2 flex items-center justify-between bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">SKU Sistem:</span>
                    <span className="font-mono font-black text-xs text-slate-800 bg-white px-2 py-0.5 rounded border border-slate-300">
                      {editingProduct.sku}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-medium hidden sm:inline">Terkunci otomatis (Aman untuk barcode stiker)</span>
                </div>

                <div className="md:col-span-2">
                  <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                    Nama Barang *
                  </label>
                  <input
                    type="text"
                    required
                    value={editFormData.name}
                    onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm font-bold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-amber-600"
                  />
                </div>

                <div className="md:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block">
                      Kategori *
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowNewCategoryInline((prev) => !prev)}
                      className="text-[11px] font-black text-amber-700 hover:text-amber-800 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{showNewCategoryInline ? "Pilih dari Daftar" : "+ Tambah Kategori Baru"}</span>
                    </button>
                  </div>

                  {showNewCategoryInline ? (
                    <div className="p-3 bg-amber-50/80 border-2 border-amber-300 rounded-xl space-y-2 animate-in fade-in">
                      <span className="text-[11px] font-bold text-amber-950 block">
                        Buat Kategori Kustom Baru:
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="Contoh: Lakban & Perekat, Kertas Foto, dll..."
                          value={newCategoryName}
                          onChange={(e) => setNewCategoryName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleCreateNewCategory();
                            }
                          }}
                          className="flex-1 px-3 py-2 text-xs font-bold text-slate-900 bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                        <button
                          type="button"
                          disabled={isCreatingCategory || !newCategoryName.trim()}
                          onClick={handleCreateNewCategory}
                          className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white font-black text-xs rounded-lg transition active:scale-95 disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          {isCreatingCategory ? "Menyimpan..." : "Simpan & Pilih"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowNewCategoryInline(false);
                            setNewCategoryName("");
                          }}
                          className="px-2.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs rounded-lg transition shrink-0"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  ) : (
                    <select
                      value={editFormData.categoryId}
                      onChange={(e) => {
                        if (e.target.value === "__NEW__") {
                          setShowNewCategoryInline(true);
                        } else {
                          setEditFormData({ ...editFormData, categoryId: e.target.value });
                        }
                      }}
                      className="w-full px-3.5 py-2 text-sm font-bold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-amber-600"
                    >
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                      <option value="__NEW__">+ Buat Kategori Baru...</option>
                    </select>
                  )}
                </div>

                {/* 3 PILIHAN MODEL SATUAN PENJUALAN */}
                <div className="md:col-span-2">
                  <label className="text-xs font-black text-slate-800 uppercase tracking-wider block mb-2">
                    Model Satuan Penjualan Barang *
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {/* Mode 1: Hanya Eceran */}
                    <button
                      type="button"
                      onClick={() => {
                        setEditFormData({
                          ...editFormData,
                          unitMode: "PCS_ONLY",
                          hasPack: false,
                        });
                      }}
                      className={`p-3 rounded-2xl border-2 text-left transition relative cursor-pointer ${
                        editFormData.unitMode === "PCS_ONLY"
                          ? "border-amber-600 bg-amber-50/70 shadow-sm ring-1 ring-amber-500"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-base">🏷️</span>
                        <span className="text-xs font-black text-slate-900">Hanya Eceran (Pcs)</span>
                      </div>
                      <p className="text-[10px] text-slate-500 leading-tight">
                        Dijual satuan per biji (Gunting, Penggaris, Buku, dll)
                      </p>
                    </button>

                    {/* Mode 2: Hanya Grosir */}
                    <button
                      type="button"
                      onClick={() => {
                        const pName = editFormData.packName || "Pack";
                        setEditFormData({
                          ...editFormData,
                          unitMode: "PACK_ONLY",
                          hasPack: true,
                          packQuantity: 1,
                          packName: pName,
                          packPrice: editFormData.sellingPrice,
                          packBarcode: editFormData.barcode,
                        });
                      }}
                      className={`p-3 rounded-2xl border-2 text-left transition relative cursor-pointer ${
                        editFormData.unitMode === "PACK_ONLY"
                          ? "border-blue-600 bg-blue-50/70 shadow-sm ring-1 ring-blue-500"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-base">📦</span>
                        <span className="text-xs font-black text-slate-900">Hanya Grosir (Pack/Rim)</span>
                      </div>
                      <p className="text-[10px] text-slate-500 leading-tight">
                        Dijual utuh per dus/rim/pack (Kertas HVS, Paperclip Box)
                      </p>
                    </button>

                    {/* Mode 3: Keduanya */}
                    <button
                      type="button"
                      onClick={() => {
                        setEditFormData({
                          ...editFormData,
                          unitMode: "BOTH",
                          hasPack: true,
                          packQuantity: editFormData.packQuantity && editFormData.packQuantity > 1 ? editFormData.packQuantity : 10,
                          packName: editFormData.packName || "Pack",
                          packPrice: editFormData.packPrice || (editFormData.sellingPrice * 10),
                          packBarcode: editFormData.packBarcode || (editFormData.barcode + "P"),
                        });
                      }}
                      className={`p-3 rounded-2xl border-2 text-left transition relative cursor-pointer ${
                        editFormData.unitMode === "BOTH"
                          ? "border-purple-600 bg-purple-50/70 shadow-sm ring-1 ring-purple-500"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-base">🔄</span>
                        <span className="text-xs font-black text-slate-900">Keduanya (Pcs &amp; Pack)</span>
                      </div>
                      <p className="text-[10px] text-slate-500 leading-tight">
                        Bisa eceran &amp; ada diskon grosir per kemasan pack (Pulpen, Tipex)
                      </p>
                    </button>
                  </div>
                </div>

                {/* INPUT FIELD DINAMIS SESUAI MODE */}
                {editFormData.unitMode === "PACK_ONLY" ? (
                  <>
                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Nama Satuan Kemasan Grosir *
                      </label>
                      <input
                        type="text"
                        required
                        value={editFormData.packName || ""}
                        onChange={(e) => setEditFormData({ ...editFormData, packName: e.target.value })}
                        placeholder="Contoh: Pack, Rim, Box, Lusin, Dus"
                        className="w-full px-3.5 py-2 text-sm font-bold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-amber-600"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Kode Barcode Kemasan {editFormData.packName || "Pack"} *
                      </label>
                      <input
                        type="text"
                        required
                        value={editFormData.barcode}
                        onChange={(e) => setEditFormData({ ...editFormData, barcode: e.target.value, packBarcode: e.target.value })}
                        className="w-full px-3.5 py-2 text-sm font-mono font-bold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-amber-600"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Harga Modal / Beli per {editFormData.packName || "Pack"} (HPP) *
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={editFormData.costPrice}
                        onChange={(e) => setEditFormData({ ...editFormData, costPrice: Number(e.target.value) || 0 })}
                        className="w-full px-3.5 py-2 text-sm font-extrabold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-amber-600"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Harga Jual Pelanggan per {editFormData.packName || "Pack"} *
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={editFormData.sellingPrice}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0;
                          setEditFormData({ ...editFormData, sellingPrice: val, packPrice: val });
                        }}
                        className="w-full px-3.5 py-2 text-sm font-extrabold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-amber-600"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Sisa Stok (Jumlah {editFormData.packName || "Pack"})
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editFormData.stock}
                        onChange={(e) => setEditFormData({ ...editFormData, stock: Number(e.target.value) || 0 })}
                        className="w-full px-3.5 py-2 text-sm font-extrabold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-amber-600"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Batas Alert Stok Kritis ({editFormData.packName || "Pack"})
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={editFormData.minStock}
                        onChange={(e) => setEditFormData({ ...editFormData, minStock: Number(e.target.value) || 1 })}
                        className="w-full px-3.5 py-2 text-sm font-extrabold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-amber-600"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Kode Barcode Eceran *
                      </label>
                      <input
                        type="text"
                        required
                        value={editFormData.barcode}
                        onChange={(e) => setEditFormData({ ...editFormData, barcode: e.target.value })}
                        className="w-full px-3.5 py-2 text-sm font-mono font-bold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-amber-600"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Harga Modal / Beli (HPP) per Pcs *
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={editFormData.costPrice}
                        onChange={(e) => setEditFormData({ ...editFormData, costPrice: Number(e.target.value) || 0 })}
                        className="w-full px-3.5 py-2 text-sm font-extrabold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-amber-600"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Harga Jual Eceran Pelanggan (Rp/Pcs) *
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={editFormData.sellingPrice}
                        onChange={(e) => setEditFormData({ ...editFormData, sellingPrice: Number(e.target.value) || 0 })}
                        className="w-full px-3.5 py-2 text-sm font-extrabold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-amber-600"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        {editFormData.unitMode === "BOTH" ? "Total Stok Fisik Gudang (Pcs)" : "Sisa Stok Fisik (Pcs)"}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editFormData.stock}
                        onChange={(e) => setEditFormData({ ...editFormData, stock: Number(e.target.value) || 0 })}
                        className="w-full px-3.5 py-2 text-sm font-extrabold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-amber-600"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                        Batas Alert Stok Kritis (Pcs)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={editFormData.minStock}
                        onChange={(e) => setEditFormData({ ...editFormData, minStock: Number(e.target.value) || 1 })}
                        className="w-full px-3.5 py-2 text-sm font-extrabold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-amber-600"
                      />
                    </div>
                  </>
                )}

                {/* Multi-Satuan Detail Box Khusus Mode "BOTH" */}
                {editFormData.unitMode === "BOTH" && (
                  <div className="md:col-span-2 bg-gradient-to-r from-purple-50/70 to-blue-50/70 border border-purple-200 rounded-2xl p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-black text-purple-950 uppercase tracking-wider flex items-center gap-1.5">
                        <span>📦</span> Informasi Kemasan Grosir / Pack
                      </span>
                      <span className="text-[10px] bg-purple-100 text-purple-800 font-extrabold px-2 py-0.5 rounded-full">
                        Multi-Satuan Aktif
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1">Nama Satuan Pack *</label>
                        <input
                          type="text"
                          placeholder="Contoh: Pack, Lusin, Rim"
                          value={editFormData.packName || ""}
                          onChange={(e) => setEditFormData({ ...editFormData, packName: e.target.value })}
                          className="w-full px-3 py-2 text-xs font-bold bg-white border border-slate-300 rounded-xl focus:border-purple-600"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1">Isi (Pcs) per Pack *</label>
                        <input
                          type="number"
                          min={2}
                          placeholder="Contoh: 10 atau 12"
                          value={editFormData.packQuantity || ""}
                          onChange={(e) => setEditFormData({ ...editFormData, packQuantity: Number(e.target.value) || 0 })}
                          className="w-full px-3 py-2 text-xs font-bold bg-white border border-slate-300 rounded-xl focus:border-purple-600"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1">Harga per Pack (Rp) *</label>
                        <input
                          type="number"
                          min={0}
                          placeholder="Contoh: 45000"
                          value={editFormData.packPrice || ""}
                          onChange={(e) => setEditFormData({ ...editFormData, packPrice: Number(e.target.value) || 0 })}
                          className="w-full px-3 py-2 text-xs font-black text-purple-800 bg-white border border-slate-300 rounded-xl focus:border-purple-600"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1">
                          Barcode Pack (Dus/Box)
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            placeholder="Scan barcode dus/pack"
                            value={editFormData.packBarcode || ""}
                            onChange={(e) => setEditFormData({ ...editFormData, packBarcode: e.target.value })}
                            className="w-full px-2.5 py-2 text-xs font-mono font-bold bg-white border border-slate-300 rounded-xl"
                          />
                          <button
                            type="button"
                            onClick={() => setEditFormData({ ...editFormData, packBarcode: (editFormData.barcode || "899") + "P" })}
                            className="px-2 py-1 bg-purple-100 hover:bg-purple-200 text-purple-800 text-[10px] font-bold rounded-lg border border-purple-300 shrink-0"
                            title="Auto-generate Barcode Pack"
                          >
                            Auto
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-200 shrink-0 pb-safe">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 rounded-xl"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition shadow-sm"
                >
                  {submitting ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: TAMBAH USER KARYAWAN / ADMIN BARU                                */}
      {/* ========================================================================= */}
      {showAddUserModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-blue-600 text-white p-5 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base">Tambah Akun Pengguna Baru</h3>
                <p className="text-xs text-blue-100">Buat akun untuk kasir atau admin tambahan</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddUserModal(false)}
                className="text-blue-100 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="p-6 space-y-4">
              <div>
                <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                  Nama Lengkap *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Siti Rahma (Kasir Pagi)"
                  value={userFormData.name}
                  onChange={(e) => setUserFormData({ ...userFormData, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm font-bold text-slate-900 placeholder:text-slate-400 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                  Username Login *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: siti"
                  value={userFormData.username}
                  onChange={(e) => setUserFormData({ ...userFormData, username: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm font-bold text-slate-900 placeholder:text-slate-400 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                  Peran (Role) *
                </label>
                <select
                  value={userFormData.role}
                  onChange={(e) => setUserFormData({ ...userFormData, role: e.target.value as "ADMIN" | "KARYAWAN" })}
                  className="w-full px-3.5 py-2.5 text-sm font-bold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                >
                  <option value="KARYAWAN">KARYAWAN (Hanya Layar Kasir POS)</option>
                  <option value="ADMIN">ADMIN (Akses Penuh Backoffice & Kasir)</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                  {userFormData.role === "KARYAWAN" ? "PIN Kasir (4–6 Digit Angka) *" : "PIN / Password Admin *"}
                </label>
                <input
                  type={userFormData.role === "KARYAWAN" ? "text" : "password"}
                  required
                  maxLength={userFormData.role === "KARYAWAN" ? 8 : 32}
                  placeholder={userFormData.role === "KARYAWAN" ? "Contoh: 1234 atau 5678" : "Minimal 4 karakter / digit"}
                  value={userFormData.password}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (userFormData.role === "KARYAWAN") {
                      // Hanya izinkan digit angka untuk kasir
                      setUserFormData({ ...userFormData, password: val.replace(/\D/g, "") });
                    } else {
                      setUserFormData({ ...userFormData, password: val });
                    }
                  }}
                  className="w-full px-3.5 py-2.5 text-sm font-bold text-slate-900 placeholder:text-slate-400 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 font-mono tracking-wider"
                />
                <p className="text-[11px] text-slate-500 mt-1 font-medium">
                  {userFormData.role === "KARYAWAN"
                    ? "Kasir akan menggunakan PIN angka ini saat login di layar kasir POS."
                    : "PIN/Sandi untuk membuka Backoffice Pemilik dan Layar Kasir."}
                </p>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowAddUserModal(false)}
                  className="px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 rounded-xl"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-sm transition"
                >
                  {submitting ? "Menyimpan..." : "Buat Akun"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: EDIT USER & ROLE                                                 */}
      {/* ========================================================================= */}
      {editingUser && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-slate-900 text-white p-5 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base">Edit User @{editingUser.username}</h3>
                <p className="text-xs text-slate-300">Ubah nama, peran, atau reset password</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateUser} className="p-6 space-y-4">
              <div>
                <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                  Nama Lengkap *
                </label>
                <input
                  type="text"
                  required
                  value={editUserFormData.name}
                  onChange={(e) => setEditUserFormData({ ...editUserFormData, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm font-bold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                  Peran (Role) *
                </label>
                <select
                  value={editUserFormData.role}
                  onChange={(e) => setEditUserFormData({ ...editUserFormData, role: e.target.value as "ADMIN" | "KARYAWAN" })}
                  className="w-full px-3.5 py-2.5 text-sm font-bold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                >
                  <option value="KARYAWAN">KARYAWAN (Hanya Layar Kasir POS)</option>
                  <option value="ADMIN">ADMIN (Akses Penuh Backoffice & Kasir)</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1">
                  {editUserFormData.role === "KARYAWAN"
                    ? "Reset PIN Kasir Baru (Kosongkan jika tidak diubah)"
                    : "Reset PIN / Password Admin (Kosongkan jika tidak diubah)"}
                </label>
                <input
                  type={editUserFormData.role === "KARYAWAN" ? "text" : "password"}
                  maxLength={editUserFormData.role === "KARYAWAN" ? 8 : 32}
                  placeholder={
                    editUserFormData.role === "KARYAWAN"
                      ? "Masukkan 4–6 digit PIN baru (contoh: 1234)..."
                      : "Masukkan password baru..."
                  }
                  value={editUserFormData.password}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (editUserFormData.role === "KARYAWAN") {
                      setEditUserFormData({ ...editUserFormData, password: val.replace(/\D/g, "") });
                    } else {
                      setEditUserFormData({ ...editUserFormData, password: val });
                    }
                  }}
                  className="w-full px-3.5 py-2.5 text-sm font-bold text-slate-900 placeholder:text-slate-400 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 font-mono tracking-wider"
                />
                <p className="text-[11px] text-slate-500 mt-1 font-medium">
                  {editUserFormData.role === "KARYAWAN"
                    ? "Isi dengan angka baru jika ingin mengubah PIN kasir ini."
                    : "Isi jika ingin mengubah sandi/PIN admin."}
                </p>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 rounded-xl"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-sm transition"
                >
                  {submitting ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 5: RESTOCK STOK MASUK                                               */}
      {/* ========================================================================= */}
      {restockProduct && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-emerald-700 text-white p-5 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base">Restock Barang Masuk</h3>
                <p className="text-xs text-emerald-100">{restockProduct.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setRestockProduct(null)}
                className="text-emerald-200 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleExecuteRestock} className="p-6 space-y-4">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 flex justify-between items-center text-xs">
                <span className="text-slate-700 font-bold">Stok Fisik Saat Ini:</span>
                <span className="font-black text-slate-900 text-base">{restockProduct.stock} pcs</span>
              </div>

              <div>
                <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wider block mb-1.5">
                  Jumlah Stok Masuk (+ pcs) *
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-full px-4 py-2.5 text-xl font-black text-slate-900 border-2 border-slate-300 focus:border-emerald-600 rounded-xl focus:outline-none"
                  autoFocus
                />
              </div>

              <div className="text-xs font-semibold text-emerald-900 bg-emerald-50 p-3 rounded-xl border border-emerald-200">
                Stok setelah restock: <b>{restockProduct.stock + restockQty} pcs</b>.
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRestockProduct(null)}
                  className="px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 rounded-xl"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isRestocking}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition shadow-sm"
                >
                  {isRestocking ? "Menyimpan..." : "Konfirmasi Tambah Stok"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 6: CETAK ULANG LABEL BARCODE SPESIFIK                               */}
      {/* ========================================================================= */}
      {selectedProductForBarcode && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-2 sm:p-4">
          <div className="bg-white w-full max-w-md max-h-[92dvh] flex flex-col rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-slate-900 text-white p-4 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-extrabold text-sm">Cetak Stiker Barcode Produk</h3>
                <p className="text-xs text-slate-300">{selectedProductForBarcode.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProductForBarcode(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto flex-1">
              {/* Jika mode BOTH, tampilkan switch label */}
              {selectedProductForBarcode.unitMode === "BOTH" && (
                <div className="flex items-center justify-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setBarcodeModalUnit("PCS")}
                    className={`flex-1 py-1 text-xs font-extrabold rounded-lg transition text-center ${
                      barcodeModalUnit === "PCS"
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    🏷️ Eceran (Rp {selectedProductForBarcode.sellingPrice.toLocaleString("id-ID")})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBarcodeModalUnit("PACK")}
                    className={`flex-1 py-1 text-xs font-extrabold rounded-lg transition text-center ${
                      barcodeModalUnit === "PACK"
                        ? "bg-purple-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    📦 Grosir / Pack (Rp {(selectedProductForBarcode.packPrice || 0).toLocaleString("id-ID")})
                  </button>
                </div>
              )}
              {selectedProductForBarcode.unitMode === "PACK_ONLY" && (
                <div className="text-center py-1 px-2.5 bg-blue-50 text-blue-900 rounded-xl text-xs font-black border border-blue-200">
                  📦 Label Kemasan Grosir ({selectedProductForBarcode.packName || "Pack"})
                </div>
              )}
              <BarcodeGenerator
                barcode={
                  selectedProductForBarcode.unitMode === "PACK_ONLY"
                    ? (selectedProductForBarcode.packBarcode || selectedProductForBarcode.barcode)
                    : selectedProductForBarcode.unitMode === "BOTH" && barcodeModalUnit === "PACK"
                    ? (selectedProductForBarcode.packBarcode || (selectedProductForBarcode.barcode + "P"))
                    : selectedProductForBarcode.barcode
                }
                productName={
                  selectedProductForBarcode.unitMode === "PACK_ONLY"
                    ? `${selectedProductForBarcode.name} (${selectedProductForBarcode.packName || "Pack"})`
                    : selectedProductForBarcode.unitMode === "BOTH" && barcodeModalUnit === "PACK"
                    ? `${selectedProductForBarcode.name} (${selectedProductForBarcode.packName || "Pack"} isi ${selectedProductForBarcode.packQuantity || 10})`
                    : selectedProductForBarcode.name
                }
                sellingPrice={
                  selectedProductForBarcode.unitMode === "PACK_ONLY"
                    ? (selectedProductForBarcode.packPrice || selectedProductForBarcode.sellingPrice)
                    : selectedProductForBarcode.unitMode === "BOTH" && barcodeModalUnit === "PACK"
                    ? (selectedProductForBarcode.packPrice || 0)
                    : selectedProductForBarcode.sellingPrice
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 7: BATALKAN TRANSAKSI (VOID & AUTO-RESTOCK GUDANG)                  */}
      {/* ========================================================================= */}
      {voidingTx && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-rose-600 text-white p-5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-6 h-6 text-white" />
                <div>
                  <h3 className="font-black text-base">Batalkan Transaksi (VOID)</h3>
                  <p className="text-xs text-rose-100 font-medium">{voidingTx.invoiceNumber}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setVoidingTx(null)}
                className="text-rose-200 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleVoidTransaction();
              }}
              className="p-6 space-y-4"
            >
              <div className="bg-rose-50 p-4 rounded-2xl border border-rose-200 space-y-2 text-xs">
                <div className="flex justify-between items-center text-rose-950 font-bold">
                  <span>Nominal Transaksi:</span>
                  <span className="text-base font-black text-rose-700">Rp {voidingTx.totalAmount.toLocaleString("id-ID")}</span>
                </div>
                <p className="text-rose-800 leading-relaxed text-[11px]">
                  ⚠️ <b>Peringatan:</b> Pembatalan ini akan otomatis mengembalikan seluruh stok barang pada transaksi ini ke gudang dan mengurangi omzet laporan.
                </p>
              </div>

              <div>
                <label className="text-xs font-black text-slate-800 uppercase tracking-wider block mb-1.5">
                  Alasan Pembatalan Transaksi *
                </label>
                <textarea
                  required
                  rows={3}
                  value={voidReasonInput}
                  onChange={(e) => setVoidReasonInput(e.target.value)}
                  placeholder="Contoh: Kasir salah input nominal / Salah pilih barang ATK / Pelanggan membatalkan pembelian"
                  className="w-full px-3.5 py-2.5 text-xs text-slate-900 font-medium border border-slate-300 focus:border-rose-600 rounded-xl focus:outline-none"
                  autoFocus
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setVoidingTx(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 rounded-xl"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={isVoidSubmitting || !voidReasonInput.trim()}
                  className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-black rounded-xl transition shadow-md shadow-rose-600/20"
                >
                  {isVoidSubmitting ? "Memproses Void..." : "Ya, Batalkan & Restok"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL PILIHAN HAPUS PRODUK (SOFT DELETE VS FORCE DELETE BERSIH) */}
      {productToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900">Kelola / Hapus Barang</h3>
                  <p className="text-[11px] text-slate-500">Pilih metode penghapusan produk</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProductToDelete(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-xs font-bold text-slate-800">{productToDelete.name}</div>
                <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                  Barcode: {productToDelete.barcode} • Stok: {productToDelete.stock} pcs
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded ${
                    productToDelete.isActive !== false ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                  }`}>
                    {productToDelete.isActive !== false ? "Status: Aktif di Kasir" : "Status: Diarsipkan (Nonaktif)"}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                {/* Opsi 1: Hapus Permanen Bersih (Force Delete) */}
                <div className="p-3.5 rounded-xl border-2 border-rose-200 hover:border-rose-400 bg-rose-50/40 transition">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-black text-rose-900 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        Hapus Permanen Bersih (Force Delete)
                      </div>
                      <p className="text-[11px] text-rose-700 mt-1 leading-relaxed">
                        Hapus produk secara total dari database toko. Jika ada transaksi tes/demo lama, relasinya akan dilepaskan sehingga produk hilang tuntas tanpa merusak angka laporan kas.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isDeletingProduct}
                    onClick={() => executeDeleteProduct(true)}
                    className="mt-3 w-full py-2 bg-rose-600 hover:bg-rose-700 active:bg-rose-800 disabled:opacity-50 text-white font-extrabold text-xs rounded-lg transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isDeletingProduct ? "Memproses Hapus..." : "Hapus Permanen Sekarang"}</span>
                  </button>
                </div>

                {/* Opsi 2: Arsipkan / Sembunyikan (Soft Delete) */}
                {productToDelete.isActive !== false && (
                  <div className="p-3.5 rounded-xl border border-amber-200 hover:border-amber-400 bg-amber-50/40 transition">
                    <div className="text-xs font-black text-amber-900 flex items-center gap-1.5">
                      <Archive className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      Arsipkan Saja (Nonaktifkan)
                    </div>
                    <p className="text-[11px] text-amber-700 mt-1 leading-relaxed">
                      Sembunyikan produk dari layar kasir dan etalase toko. Produk tidak bisa dijual lagi, namun tetap tersimpan di riwayat arsip toko.
                    </p>
                    <button
                      type="button"
                      disabled={isDeletingProduct}
                      onClick={() => executeDeleteProduct(false)}
                      className="mt-3 w-full py-2 bg-amber-600 hover:bg-amber-700 active:bg-amber-800 disabled:opacity-50 text-white font-extrabold text-xs rounded-lg transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>{isDeletingProduct ? "Memproses..." : "Pindahkan ke Arsip"}</span>
                    </button>
                  </div>
                )}

                {/* Opsi Pulihkan jika sudah nonaktif */}
                {productToDelete.isActive === false && (
                  <button
                    type="button"
                    disabled={isDeletingProduct}
                    onClick={() => handleRestoreProduct(productToDelete)}
                    className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-50 text-white font-extrabold text-xs rounded-xl transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Pulihkan &amp; Aktifkan Kembali ke Kasir</span>
                  </button>
                )}
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setProductToDelete(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition"
                >
                  Batal
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL RESET TRANSAKSI & SHIFT UJI COBA (FRESH LAUNCH TOKO) */}
      {showResetDemoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border-2 border-rose-200 animate-in fade-in zoom-in-95">
            <div className="flex items-start gap-4 mb-4">
              <div className="p-3 bg-rose-100 text-rose-600 rounded-2xl shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Reset Data Uji Coba Toko
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Bersihkan transaksi &amp; shift demo agar pembukuan toko dimulai dari 0 saat buka resmi.
                </p>
              </div>
            </div>

            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 mb-4 text-xs text-rose-950 space-y-2">
              <p className="font-black text-rose-900">⚠️ Perhatian Khusus:</p>
              <ul className="list-disc list-inside space-y-1 text-[11px] text-rose-800">
                <li>Seluruh riwayat struk penjualan uji coba akan <b>dihapus bersih</b>.</li>
                <li>Rekap tutup shift kasir (Z-Report) lama akan <b>direset ke 0</b>.</li>
                <li>Grafik omzet penjualan akan kembali mulai dari <b>Rp 0</b>.</li>
                <li><b>Master barang, kategori, pengguna/kasir, &amp; pengaturan QRIS TETAP AMAN (TIDAK AKAN TERHAPUS).</b></li>
              </ul>
            </div>

            <div className="space-y-2 mb-5">
              <label className="text-xs font-bold text-slate-700 block">
                Ketik kata <span className="font-black text-rose-600 bg-rose-100 px-1.5 py-0.5 rounded border border-rose-200">RESET</span> untuk konfirmasi:
              </label>
              <input
                type="text"
                placeholder='Ketik "RESET"'
                value={resetConfirmInput}
                onChange={(e) => setResetConfirmInput(e.target.value)}
                className="w-full px-3.5 py-2.5 border-2 border-slate-300 font-black text-slate-900 text-sm rounded-xl focus:outline-none focus:border-rose-500 uppercase tracking-widest text-center"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isResettingDemo}
                onClick={() => {
                  setShowResetDemoModal(false);
                  setResetConfirmInput("");
                }}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isResettingDemo || resetConfirmInput.trim().toUpperCase() !== "RESET"}
                onClick={handleExecuteResetDemo}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 active:bg-rose-800 disabled:opacity-40 text-white font-extrabold text-xs rounded-xl transition shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isResettingDemo ? "Sedang Menghapus..." : "Ya, Hapus &amp; Reset Data"}</span>
                <span>{isResettingDemo ? "Sedang Menghapus..." : "Ya, Hapus & Reset Data"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL MANAJEMEN KATEGORI BARANG (KELOLA, EDIT NAMA, HAPUS) */}
      {showCategoryManagerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 flex flex-col max-h-[90vh]">
            {/* Header Modal */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl border border-emerald-100">
                  <FolderTree className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Manajemen Kategori Barang
                  </h3>
                  <p className="text-xs text-slate-500">
                    Kelola, ubah nama, atau hapus kategori inventaris etalase
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowCategoryManagerModal(false);
                  setEditingCategoryId(null);
                  setEditingCategoryName("");
                  setNewCatInput("");
                }}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Input Tambah Kategori Baru Cepat */}
            <div className="py-4 border-b border-slate-100 shrink-0">
              <label className="text-xs font-bold text-slate-700 block mb-1.5">
                Tambah Kategori Baru:
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Contoh: Lakban & Perekat, Flashdisk, Kertas Folio..."
                  value={newCatInput}
                  onChange={(e) => setNewCatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCategoryFromManager();
                    }
                  }}
                  className="flex-1 px-3.5 py-2 text-xs font-bold text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                />
                <button
                  type="button"
                  disabled={isCreatingCategory || !newCatInput.trim()}
                  onClick={handleAddCategoryFromManager}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-50 text-white font-extrabold text-xs rounded-xl transition shadow-xs flex items-center gap-1.5 cursor-pointer shrink-0 active:scale-95"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isCreatingCategory ? "Menyimpan..." : "Tambah"}</span>
                </button>
              </div>
            </div>

            {/* Daftar Kategori */}
            <div className="flex-1 overflow-y-auto py-3 space-y-2 pr-1">
              <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-slate-500 px-1 mb-1">
                <span>Daftar Kategori ({categories.length})</span>
                <span>Jumlah Produk</span>
              </div>

              {categories.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400">
                  Belum ada kategori terdaftar.
                </div>
              ) : (
                categories.map((cat) => {
                  const isEditing = editingCategoryId === cat.id;
                  const prodCount = cat._count?.products ?? 0;

                  return (
                    <div
                      key={cat.id}
                      className="p-3 bg-slate-50 hover:bg-slate-100/80 rounded-2xl border border-slate-200 flex items-center justify-between gap-3 transition"
                    >
                      {isEditing ? (
                        <div className="flex items-center gap-2 flex-1">
                          <input
                            type="text"
                            value={editingCategoryName}
                            onChange={(e) => setEditingCategoryName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleUpdateCategory(cat.id);
                              }
                            }}
                            className="flex-1 px-3 py-1.5 text-xs font-bold text-slate-900 bg-white border-2 border-emerald-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-200"
                            autoFocus
                          />
                          <button
                            type="button"
                            disabled={isUpdatingCategory || !editingCategoryName.trim()}
                            onClick={() => handleUpdateCategory(cat.id)}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-lg transition active:scale-95 disabled:opacity-50 cursor-pointer shrink-0"
                          >
                            {isUpdatingCategory ? "..." : "Simpan"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCategoryId(null);
                              setEditingCategoryName("");
                            }}
                            className="px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs rounded-lg transition shrink-0"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Tags className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span className="font-extrabold text-xs text-slate-800 truncate">
                              {cat.name}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                prodCount > 0
                                  ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                                  : "bg-slate-200 text-slate-600"
                              }`}
                            >
                              {prodCount} Barang
                            </span>

                            {/* Tombol Edit Nama */}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCategoryId(cat.id);
                                setEditingCategoryName(cat.name);
                              }}
                              className="p-1.5 text-amber-700 hover:bg-amber-100 rounded-lg transition border border-amber-200 bg-amber-50 cursor-pointer"
                              title="Ubah Nama Kategori"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>

                            {/* Tombol Hapus Kategori */}
                            <button
                              type="button"
                              disabled={isDeletingCategory}
                              onClick={() => handleDeleteCategory(cat)}
                              className={`p-1.5 rounded-lg transition border cursor-pointer ${
                                prodCount > 0
                                  ? "text-slate-300 border-slate-200 hover:bg-slate-100"
                                  : "text-rose-600 hover:bg-rose-100 border-rose-200 bg-rose-50"
                              }`}
                              title={
                                prodCount > 0
                                  ? `Tidak dapat dihapus (masih digunakan oleh ${prodCount} barang)`
                                  : "Hapus Kategori Kosong Ini"
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer Modal */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 shrink-0">
              <span className="text-[11px]">
                Tip: Kategori yang masih berisi barang tidak dapat dihapus untuk melindungi data penjualan.
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowCategoryManagerModal(false);
                  setEditingCategoryId(null);
                  setEditingCategoryName("");
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SCANNER KAMERA UNTUK INPUT MASTER BARANG BARU */}
      <CameraBarcodeScanner
        isOpen={showAddCameraScanner}
        onClose={() => setShowAddCameraScanner(false)}
        onScanSuccess={(decodedText) => {
          handleBarcodeScanOrChange(decodedText);
          setShowAddCameraScanner(false);
          playBeepSound();
        }}
      />
    </div>
  );
}
