const Order = require("../../models/orderSchema");
const Product = require("../../models/productSchema");
const User = require("../../models/userSchema");
const PDFDocument = require("pdfkit");
const ExcelJS = require("exceljs");

// Helper function to build date query based on filter
const getDateFilter = (filterType, startDate, endDate) => {
  const now = new Date();
  let start = new Date();
  let end = new Date();

  switch (filterType) {
    case "daily":
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      break;

    case "weekly": {
      // Last 7 days
      start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      start.setHours(0, 0, 0, 0);
      end.setHours(23, 59, 59, 999);
      break;
    }

    case "monthly":
      start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
      break;

    case "yearly":
      start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
      end = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);
      break;

    case "custom":
      if (startDate && endDate) {
        start = new Date(startDate);
        start.setHours(0, 0, 0, 0);
        end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
      } else {
        // default to current month if dates missing
        start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
        end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
      }
      break;

    default:
      // Default to all-time or last 30 days
      start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      start.setHours(0, 0, 0, 0);
      end.setHours(23, 59, 59, 999);
      break;
  }

  return { start, end };
};

// ================= Load Sales Report Page =================
const getSalesReportPage = async (req, res) => {
  try {
    const filterType = req.query.filterType || "monthly";
    const startDate = req.query.startDate || "";
    const endDate = req.query.endDate || "";
    const page = parseInt(req.query.page) || 1;
    const limit = 10;

    const { start, end } = getDateFilter(filterType, startDate, endDate);

    // Query orders within date range excluding cancelled orders for sales numbers
    const baseQuery = {
      createdAt: { $gte: start, $lte: end },
      status: { $ne: "Cancelled" }
    };

    // Calculate aggregated summary statistics
    const summaryAgg = await Order.aggregate([
      { $match: baseQuery },
      {
        $group: {
          _id: null,
          totalSalesCount: { $sum: 1 },
          totalOrderAmount: { $sum: "$totalAmount" },
          totalCouponDiscount: { $sum: "$couponDiscount" },
          totalSubtotal: { $sum: "$subtotal" }
        }
      }
    ]);

    const summary = summaryAgg.length > 0
      ? summaryAgg[0]
      : { totalSalesCount: 0, totalOrderAmount: 0, totalCouponDiscount: 0, totalSubtotal: 0 };

    // Calculate product discount estimate if any
    const totalDiscount = (summary.totalCouponDiscount || 0) + 
      Math.max(0, (summary.totalSubtotal || 0) - (summary.totalOrderAmount || 0));

    // Total matched count for pagination
    const totalOrders = await Order.countDocuments(baseQuery);
    const totalPages = Math.ceil(totalOrders / limit) || 1;

    // Fetch paginated orders
    const orders = await Order.find(baseQuery)
      .populate("userId", "name email")
      .populate("items.productId", "productName")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    res.render("admin/salesReport", {
      orders,
      summary,
      totalDiscount,
      filterType,
      startDate,
      endDate,
      currentPage: page,
      totalPages,
      totalOrders,
      dateRangeStr: `${start.toLocaleDateString("en-IN")} - ${end.toLocaleDateString("en-IN")}`
    });

  } catch (error) {
    console.error("Sales Report Page Error:", error);
    res.redirect("/pageerror");
  }
};

// ================= Download Excel Report =================
const downloadExcelReport = async (req, res) => {
  try {
    const filterType = req.query.filterType || "monthly";
    const startDate = req.query.startDate || "";
    const endDate = req.query.endDate || "";

    const { start, end } = getDateFilter(filterType, startDate, endDate);

    const baseQuery = {
      createdAt: { $gte: start, $lte: end },
      status: { $ne: "Cancelled" }
    };

    const orders = await Order.find(baseQuery)
      .populate("userId", "name email")
      .populate("items.productId", "productName")
      .sort({ createdAt: -1 })
      .lean();

    // Summary calculation
    const totalSales = orders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const totalCouponDiscount = orders.reduce((sum, o) => sum + (o.couponDiscount || 0), 0);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "VogueLuxe Admin";
    workbook.created = new Date();

    const sheet = workbook.addWorksheet("Sales Report");

    // Title & Metadata
    sheet.mergeCells("A1", "H1");
    const titleCell = sheet.getCell("A1");
    titleCell.value = "VOGUELUXE - SALES REPORT";
    titleCell.font = { name: "Arial", size: 16, bold: true, color: { argb: "FFFFFFFF" } };
    titleCell.alignment = { horizontal: "center", vertical: "middle" };
    titleCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1E293B" }
    };
    sheet.getRow(1).height = 35;

    sheet.mergeCells("A2", "H2");
    const subtitleCell = sheet.getCell("A2");
    subtitleCell.value = `Filter: ${filterType.toUpperCase()} | Period: ${start.toLocaleDateString("en-IN")} to ${end.toLocaleDateString("en-IN")} | Generated On: ${new Date().toLocaleString("en-IN")}`;
    subtitleCell.font = { size: 10, italic: true };
    subtitleCell.alignment = { horizontal: "center", vertical: "middle" };
    sheet.getRow(2).height = 22;

    // Summary block in sheet
    sheet.addRow([]);
    const summaryRow1 = sheet.addRow(["Summary Metric", "Value", "", "", "", "", "", ""]);
    summaryRow1.font = { bold: true };
    sheet.addRow(["Total Orders Count", orders.length]);
    sheet.addRow(["Total Sales Revenue (₹)", totalSales]);
    sheet.addRow(["Total Coupon Discounts (₹)", totalCouponDiscount]);
    sheet.addRow([]);

    // Table Headers
    const headers = [
      "Order ID",
      "Date",
      "Customer Name",
      "Payment Method",
      "Payment Status",
      "Coupon Discount (₹)",
      "Order Status",
      "Total Amount (₹)"
    ];
    const headerRow = sheet.addRow(headers);
    headerRow.height = 26;
    headerRow.eachCell((cell) => {
      cell.font = { name: "Arial", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF334155" }
      };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.border = {
        top: { style: "thin" },
        bottom: { style: "thin" },
        left: { style: "thin" },
        right: { style: "thin" }
      };
    });

    // Populate rows
    orders.forEach((order) => {
      const row = sheet.addRow([
        order.orderID || order._id.toString().slice(-8),
        new Date(order.createdAt).toLocaleDateString("en-IN"),
        order.userId?.name || order.address?.name || "Guest",
        order.paymentMethod || "N/A",
        order.paymentStatus || "Pending",
        order.couponDiscount || 0,
        order.status || "Pending",
        order.totalAmount || 0
      ]);

      row.height = 20;
      row.eachCell((cell, colNumber) => {
        cell.alignment = { vertical: "middle", horizontal: (colNumber >= 6 ? "right" : "left") };
        cell.border = {
          bottom: { style: "thin", color: { argb: "FFE2E8F0" } }
        };
      });
    });

    // Total Row
    const totalRow = sheet.addRow([
      "TOTAL",
      "",
      "",
      "",
      "",
      totalCouponDiscount,
      "",
      totalSales
    ]);
    totalRow.height = 24;
    totalRow.font = { bold: true };
    totalRow.eachCell((cell) => {
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF1F5F9" }
      };
      cell.border = {
        top: { style: "medium" },
        bottom: { style: "medium" }
      };
    });

    // Auto-fit column widths
    sheet.columns.forEach((col) => {
      let maxLen = 15;
      col.eachCell({ includeEmpty: false }, (cell) => {
        const val = cell.value ? cell.value.toString() : "";
        if (val.length > maxLen) maxLen = Math.min(val.length + 3, 35);
      });
      col.width = maxLen;
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=SalesReport_${filterType}_${Date.now()}.xlsx`
    );

    await workbook.xlsx.write(res);
    res.end();

  } catch (error) {
    console.error("Download Excel Report Error:", error);
    res.redirect("/pageerror");
  }
};

// ================= Download PDF Report =================
const downloadPdfReport = async (req, res) => {
  try {
    const filterType = req.query.filterType || "monthly";
    const startDate = req.query.startDate || "";
    const endDate = req.query.endDate || "";

    const { start, end } = getDateFilter(filterType, startDate, endDate);

    const baseQuery = {
      createdAt: { $gte: start, $lte: end },
      status: { $ne: "Cancelled" }
    };

    const orders = await Order.find(baseQuery)
      .populate("userId", "name email")
      .sort({ createdAt: -1 })
      .lean();

    const totalSales = orders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const totalCouponDiscount = orders.reduce((sum, o) => sum + (o.couponDiscount || 0), 0);

    const doc = new PDFDocument({ margin: 40, size: "A4" });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=SalesReport_${filterType}_${Date.now()}.pdf`
    );

    doc.pipe(res);

    // Header
    doc.fillColor("#1e293b").fontSize(22).font("Helvetica-Bold").text("VOGUELUXE", { align: "center" });
    doc.fillColor("#64748b").fontSize(13).font("Helvetica").text("Sales Analytics Report", { align: "center" });
    doc.moveDown(0.5);

    // Metadata & Summary Bar
    doc.fontSize(9).fillColor("#475569");
    doc.text(`Filter Type: ${filterType.toUpperCase()} | Period: ${start.toLocaleDateString("en-IN")} to ${end.toLocaleDateString("en-IN")}`, { align: "center" });
    doc.text(`Generated On: ${new Date().toLocaleString("en-IN")}`, { align: "center" });
    doc.moveDown(1);

    // Summary Box
    const boxY = doc.y;
    doc.rect(40, boxY, 515, 50).fillAndStroke("#f8fafc", "#e2e8f0");
    
    doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(10);
    doc.text("Total Orders:", 60, boxY + 12);
    doc.text("Total Sales Revenue:", 210, boxY + 12);
    doc.text("Total Discounts:", 390, boxY + 12);

    doc.font("Helvetica").fontSize(12).fillColor("#2563eb");
    doc.text(`${orders.length}`, 60, boxY + 28);
    doc.text(`Rs. ${totalSales.toLocaleString("en-IN")}`, 210, boxY + 28);
    doc.text(`Rs. ${totalCouponDiscount.toLocaleString("en-IN")}`, 390, boxY + 28);

    doc.y = boxY + 65;

    // Table Header
    const tableTop = doc.y;
    doc.rect(40, tableTop, 515, 22).fill("#1e293b");

    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(9);
    doc.text("Order ID", 45, tableTop + 6, { width: 95 });
    doc.text("Date", 145, tableTop + 6, { width: 65 });
    doc.text("Customer", 215, tableTop + 6, { width: 90 });
    doc.text("Payment", 310, tableTop + 6, { width: 65 });
    doc.text("Discount", 380, tableTop + 6, { width: 60, align: "right" });
    doc.text("Total", 445, tableTop + 6, { width: 100, align: "right" });

    let currentY = tableTop + 24;

    doc.font("Helvetica").fontSize(8).fillColor("#334155");

    orders.forEach((order, index) => {
      // Check if page overflow
      if (currentY > 750) {
        doc.addPage();
        currentY = 40;

        // Re-render header on new page
        doc.rect(40, currentY, 515, 20).fill("#1e293b");
        doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(9);
        doc.text("Order ID", 45, currentY + 5, { width: 95 });
        doc.text("Date", 145, currentY + 5, { width: 65 });
        doc.text("Customer", 215, currentY + 5, { width: 90 });
        doc.text("Payment", 310, currentY + 5, { width: 65 });
        doc.text("Discount", 380, currentY + 5, { width: 60, align: "right" });
        doc.text("Total", 445, currentY + 5, { width: 100, align: "right" });
        currentY += 22;
        doc.font("Helvetica").fontSize(8).fillColor("#334155");
      }

      // Alternate row background
      if (index % 2 === 0) {
        doc.rect(40, currentY - 2, 515, 18).fill("#f8fafc");
      }

      doc.fillColor("#1e293b");
      doc.text(order.orderID || order._id.toString().slice(-8), 45, currentY + 2, { width: 95 });
      doc.text(new Date(order.createdAt).toLocaleDateString("en-IN"), 145, currentY + 2, { width: 65 });
      doc.text((order.userId?.name || order.address?.name || "Guest").slice(0, 16), 215, currentY + 2, { width: 90 });
      doc.text(order.paymentMethod || "N/A", 310, currentY + 2, { width: 65 });
      doc.text(`Rs. ${order.couponDiscount || 0}`, 380, currentY + 2, { width: 60, align: "right" });
      doc.text(`Rs. ${(order.totalAmount || 0).toLocaleString("en-IN")}`, 445, currentY + 2, { width: 100, align: "right" });

      currentY += 18;
    });

    // Summary footer in PDF
    if (currentY > 730) {
      doc.addPage();
      currentY = 40;
    }

    doc.rect(40, currentY + 2, 515, 22).fill("#e2e8f0");
    doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(9);
    doc.text("TOTAL", 45, currentY + 8);
    doc.text(`Rs. ${totalCouponDiscount.toLocaleString("en-IN")}`, 380, currentY + 8, { width: 60, align: "right" });
    doc.text(`Rs. ${totalSales.toLocaleString("en-IN")}`, 445, currentY + 8, { width: 100, align: "right" });

    doc.end();

  } catch (error) {
    console.error("Download PDF Report Error:", error);
    res.redirect("/pageerror");
  }
};

module.exports = {
  getSalesReportPage,
  downloadExcelReport,
  downloadPdfReport
};
